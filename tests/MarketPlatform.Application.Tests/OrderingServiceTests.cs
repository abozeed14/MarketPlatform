using System.Globalization;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Delivery;
using MarketPlatform.Application.Notifications;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class OrderingServiceTests
{
    [Fact]
    public async Task CreateOrderWithUnavailableProductReturnsProductUnavailable()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, productAvailable: false);
        var service = CreateService(database);

        var result = await service.CreateOrderAsync(Request(data.Product.Id), null);

        Assert.False(result.IsSuccess);
        Assert.Equal("PRODUCT_UNAVAILABLE", result.ErrorCode);
        Assert.Empty(await database.TelegramNotifications.ToListAsync());
    }

    [Fact]
    public async Task CartItemsCarryTheProductImageUrlOrNull()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var productWithImage = new Product
        {
            NameAr = "منتج بصورة",
            CategoryId = 1,
            PricingType = PricingType.Fixed,
            Unit = ProductUnit.Piece,
            PricePerUnit = 30m,
            IsActive = true,
            IsAvailable = true,
            ImageUrl = "https://images.example.com/plantain.jpg"
        };
        database.Products.Add(productWithImage);
        await database.SaveChangesAsync();

        var service = CreateService(database);
        const string phone = "+201012345678";
        await service.AddCartItemAsync(null, phone, new CartItemRequest(productWithImage.Id, 1));
        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(data.Product.Id, 1));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var items = cart.Value!.Items;
        Assert.Equal(
            "https://images.example.com/plantain.jpg",
            Assert.Single(items, item => item.ProductId == productWithImage.Id).ProductImageUrl);
        Assert.Null(Assert.Single(items, item => item.ProductId == data.Product.Id).ProductImageUrl);
    }

    [Fact]
    public async Task CreateOrderEnqueuesExactlyOnePendingSnapshotNotification()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Items = [new CartItemRequest(data.Product.Id, 2)];

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        var notification = await database.TelegramNotifications.SingleAsync();
        Assert.Equal(result.Value!.OrderNumber, notification.Order.OrderNumber);
        Assert.Equal(TelegramNotificationStatus.Pending, notification.Status);
        Assert.Equal(0, notification.RetryCount);
        Assert.Equal("test-admin-chat", notification.ChatId);
        Assert.Contains(result.Value.OrderNumber, notification.MessageText);
        Assert.Contains(request.Phone, notification.MessageText);
        Assert.Contains(
            result.Value.CurrentTotal.ToString("N2", CultureInfo.InvariantCulture),
            notification.MessageText);
        Assert.Contains("فوري", notification.MessageText);
        Assert.Contains("عدد المنتجات: 2", notification.MessageText);
    }

    [Fact]
    public async Task InvalidOrderDoesNotEnqueueNotification()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Items = Array.Empty<CartItemRequest>();

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
        Assert.Empty(await database.Orders.ToListAsync());
        Assert.Empty(await database.TelegramNotifications.ToListAsync());
    }

    [Fact]
    public async Task ScheduledNotificationContainsTheChosenSlotFromTheOrderSnapshot()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, slotDate: Today().AddDays(1));
        database.ChangeTracker.Clear();
        var request = Request(data.Product.Id, DeliveryType.Scheduled, data.Slot.Id);

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        var notification = await database.TelegramNotifications.SingleAsync();
        Assert.Contains("مجدول", notification.MessageText);
        Assert.Contains("14:00", notification.MessageText);
    }

    [Fact]
    public async Task BackgroundSendFailureDoesNotFailOrderCreationOrChangeItsStatus()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var result = await CreateService(database).CreateOrderAsync(Request(data.Product.Id), null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        var notification = await database.TelegramNotifications.SingleAsync();
        var processor = new TelegramNotificationProcessor(
            database,
            new FailedTelegramSender(),
            new FixedTimeProvider(UtcNow()),
            NullLogger<TelegramNotificationProcessor>.Instance);

        await processor.ProcessDueNotificationsAsync(CancellationToken.None);

        var order = await database.Orders.SingleAsync(
            item => item.OrderNumber == result.Value!.OrderNumber);
        Assert.Equal(OrderStatus.PendingConfirmation, order.Status);
        Assert.Equal(TelegramNotificationStatus.Failed, notification.Status);
    }

    [Fact]
    public async Task GuestOrderWithRegisteredCustomersPhoneIsNotAttachedToAccount()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var registeredCustomer = new Customer
        {
            Phone = "+201012345678",
            Name = "Registered customer",
            IsGuest = false,
            IsPhoneVerified = true,
            PasswordHash = "hash:password"
        };
        database.Customers.Add(registeredCustomer);
        await database.SaveChangesAsync();
        var service = CreateService(database);

        var result = await service.CreateOrderAsync(Request(data.Product.Id), null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        var order = await database.Orders.SingleAsync(
            candidate => candidate.OrderNumber == result.Value!.OrderNumber);
        Assert.Null(order.CustomerId);
        Assert.Null(order.Customer);
        Assert.Equal(registeredCustomer.Phone, order.CustomerPhoneSnapshot);
        Assert.Equal("Test customer", order.CustomerNameSnapshot);
        Assert.Empty(await database.Orders
            .Where(candidate => candidate.CustomerId == registeredCustomer.Id)
            .ToListAsync());
    }

    [Fact]
    public async Task GuestOrderWithoutNameSucceeds()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Name = null;

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        var order = await database.Orders.SingleAsync(
            candidate => candidate.OrderNumber == result.Value!.OrderNumber);
        // The name is stored honestly (empty), never invented.
        Assert.Equal(string.Empty, order.CustomerNameSnapshot);
        Assert.Equal(request.Phone, order.CustomerPhoneSnapshot);
    }

    [Fact]
    public async Task GuestOrderWithoutAddressDetailsSucceeds()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Address.Details = null;

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        Assert.Equal(request.Address.ZoneId, result.Value!.Address.ZoneId);
        Assert.Empty(result.Value.Address.Details);
    }

    [Fact]
    public async Task GuestOrderWithoutPhoneIsRejected()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Phone = string.Empty;

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
        Assert.Empty(await database.Orders.ToListAsync());
    }

    [Fact]
    public async Task GuestOrderWithoutZoneIsRejected()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var request = Request(data.Product.Id);
        request.Address = new OrderAddressRequest { ZoneId = null, Details = "Some details" };

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
        Assert.Empty(await database.Orders.ToListAsync());
    }

    [Fact]
    public async Task EleventhScheduledOrderForSlotReturnsSlotFull()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var database = CreateDatabase(databaseName);
        var data = await SeedAsync(database, slotDate: Today().AddDays(1));

        for (var index = 0; index < 10; index++)
        {
            await using var requestDatabase = CreateDatabase(databaseName);
            var service = CreateService(requestDatabase);
            var request = Request(data.Product.Id, DeliveryType.Scheduled, data.Slot.Id);
            request.Phone = $"+20101234{index:0000}";
            var result = await service.CreateOrderAsync(request, null);
            Assert.True(result.IsSuccess, result.ErrorMessage);
        }

        await using var finalRequestDatabase = CreateDatabase(databaseName);
        var finalService = CreateService(finalRequestDatabase);
        var eleventh = Request(data.Product.Id, DeliveryType.Scheduled, data.Slot.Id);
        eleventh.Phone = "+201012349999";
        var failure = await finalService.CreateOrderAsync(eleventh, null);

        Assert.False(failure.IsSuccess);
        Assert.Equal("SLOT_FULL", failure.ErrorCode);
        Assert.Equal(10, await finalRequestDatabase.DeliverySlotInstances
            .Where(slot => slot.Id == data.Slot.Id)
            .Select(slot => slot.ReservedCount)
            .SingleAsync());
    }

    [Fact]
    public async Task ThirdScheduledOrderForCapacityTwoSlotReturnsSlotFull()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var seedDatabase = CreateDatabase(databaseName);
        var data = await SeedAsync(seedDatabase, slotCapacity: 2);

        for (var index = 0; index < 3; index++)
        {
            await using var database = CreateDatabase(databaseName);
            var request = Request(data.Product.Id, DeliveryType.Scheduled, data.Slot.Id);
            request.Phone = $"+20101234{index:0000}";
            var result = await CreateService(database).CreateOrderAsync(request, null);
            if (index < 2)
                Assert.True(result.IsSuccess, result.ErrorMessage);
            else
            {
                Assert.False(result.IsSuccess);
                Assert.Equal("SLOT_FULL", result.ErrorCode);
            }
        }
    }

    [Fact]
    public async Task OrderCannotUseZoneAfterItIsDisabled()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var delivery = CreateDeliveryService(database);
        var zone = await delivery.CreateZoneAsync(new CreateZoneRequest("New zone", 15m));
        Assert.True(zone.IsSuccess);
        Assert.True((await delivery.SetZoneActiveAsync(zone.Value!.Id, false)).IsSuccess);
        var request = Request(data.Product.Id);
        request.Address.ZoneId = zone.Value.Id;

        var result = await CreateService(database).CreateOrderAsync(request, null);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    [Fact]
    public async Task CourierCannotBeAssignedBeforeOrderIsInProgress()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var order = await CreateService(database).CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(order.IsSuccess);
        var delivery = CreateDeliveryService(database);
        var courier = await delivery.CreateCourierAsync(
            new CreateCourierRequest("Test courier", "+201012345678"));
        Assert.True(courier.IsSuccess);

        var assigned = await delivery.AssignCourierAsync(
            order.Value!.OrderNumber, courier.Value!.Id, ActorType.Staff);

        Assert.False(assigned.IsSuccess);
        Assert.Equal("CONFLICT", assigned.ErrorCode);
        Assert.Empty(await database.Deliveries.ToListAsync());
    }

    [Fact]
    public async Task DeliveryFailureRequiresAReason()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var ordering = CreateService(database);
        var order = await ordering.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(order.IsSuccess);
        await ordering.ConfirmOrderAsync(order.Value!.OrderNumber, ActorType.Staff);
        var delivery = CreateDeliveryService(database);
        var courier = await delivery.CreateCourierAsync(
            new CreateCourierRequest("Test courier", "+201012345678"));
        Assert.True(courier.IsSuccess);
        await delivery.AssignCourierAsync(
            order.Value.OrderNumber, courier.Value!.Id, ActorType.Staff);

        var failed = await delivery.MarkDeliveryFailedAsync(
            order.Value.OrderNumber, new DeliveryFailedRequest(0), ActorType.Staff);

        Assert.False(failed.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", failed.ErrorCode);
    }

    [Fact]
    public async Task StaffCannotCancelOrderAfterCourierIsAssigned()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var ordering = CreateService(database);
        var order = await ordering.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(order.IsSuccess);
        await ordering.ConfirmOrderAsync(order.Value!.OrderNumber, ActorType.Staff);
        var delivery = CreateDeliveryService(database);
        var courier = await delivery.CreateCourierAsync(
            new CreateCourierRequest("Test courier", "+201012345678"));
        Assert.True(courier.IsSuccess);
        await delivery.AssignCourierAsync(
            order.Value.OrderNumber, courier.Value!.Id, ActorType.Staff);

        var cancelled = await ordering.CancelAdminOrderAsync(
            order.Value.OrderNumber, "Customer unavailable", ActorType.Staff);

        Assert.False(cancelled.IsSuccess);
        Assert.Equal("CONFLICT", cancelled.ErrorCode);
    }

    [Fact]
    public async Task PaymentRequiresExactFinalTotalAndRecordsCollection()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var ordering = CreateService(database);
        var order = await ordering.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(order.IsSuccess);
        await ordering.ConfirmOrderAsync(order.Value!.OrderNumber, ActorType.Staff);
        var delivery = CreateDeliveryService(database);
        var courier = await delivery.CreateCourierAsync(
            new CreateCourierRequest("Test courier", "+201012345678"));
        Assert.True(courier.IsSuccess);
        await delivery.AssignCourierAsync(
            order.Value.OrderNumber, courier.Value!.Id, ActorType.Staff);
        var delivered = await delivery.DeliverOrderAsync(order.Value.OrderNumber, ActorType.Staff);
        Assert.True(delivered.IsSuccess, delivered.ErrorMessage);
        var finalTotal = order.Value.FinalTotal!.Value;

        var wrongAmount = await delivery.CollectPaymentAsync(
            order.Value.OrderNumber,
            new CollectPaymentRequest(finalTotal + 1m, courier.Value.Id),
            ActorType.Staff);

        Assert.False(wrongAmount.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", wrongAmount.ErrorCode);
        var pendingPayment = await database.Payments.SingleAsync();
        Assert.Equal(PaymentStatus.Pending, pendingPayment.Status);
        Assert.Equal(0m, pendingPayment.AmountCollected);
        Assert.Null(pendingPayment.CollectedAt);
        Assert.Null(pendingPayment.CollectedBy);

        var collected = await delivery.CollectPaymentAsync(
            order.Value.OrderNumber,
            new CollectPaymentRequest(finalTotal, courier.Value.Id),
            ActorType.Staff);

        Assert.True(collected.IsSuccess, collected.ErrorMessage);
        var paidPayment = await database.Payments.SingleAsync();
        Assert.Equal(PaymentStatus.Paid, paidPayment.Status);
        Assert.Equal(finalTotal, paidPayment.AmountCollected);
        Assert.NotNull(paidPayment.CollectedAt);
        Assert.Equal(courier.Value.Id, paidPayment.CollectedBy);
        Assert.Equal(PaymentStatus.Paid, collected.Value!.PaymentStatus);
        Assert.Equal(PaymentStatus.Paid, (await database.Orders.SingleAsync()).PaymentStatus);
        Assert.Equal(OrderStatus.Completed, (await database.Orders.SingleAsync()).Status);
        Assert.Contains(
            await database.OrderStatusHistory.ToListAsync(),
            history => history.ToStatus == OrderStatus.Completed);
    }

    [Fact]
    public async Task PaymentCollectionRejectsDifferentCourier()
    {
        await using var database = CreateDatabase();
        var assigned = await CreateAssignedInProgressOrderAsync(database);
        var otherCourier = await assigned.Service.CreateCourierAsync(
            new CreateCourierRequest("Other courier", "+201012345679"));
        Assert.True(otherCourier.IsSuccess, otherCourier.ErrorMessage);
        var delivered = await assigned.Service.DeliverOrderAsync(
            assigned.OrderNumber, ActorType.Staff);
        Assert.True(delivered.IsSuccess, delivered.ErrorMessage);

        var result = await assigned.Service.CollectPaymentAsync(
            assigned.OrderNumber,
            new CollectPaymentRequest(assigned.FinalTotal, otherCourier.Value!.Id),
            ActorType.Staff);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
        var payment = await database.Payments.SingleAsync();
        Assert.Equal(PaymentStatus.Pending, payment.Status);
        Assert.Equal(0m, payment.AmountCollected);
        Assert.Null(payment.CollectedAt);
        Assert.Null(payment.CollectedBy);
        Assert.Equal(
            PaymentStatus.Pending,
            (await database.Orders.SingleAsync()).PaymentStatus);
    }

    [Fact]
    public async Task PaymentCollectionRejectsInactiveAssignedCourier()
    {
        await using var database = CreateDatabase();
        var assigned = await CreateAssignedInProgressOrderAsync(database);
        var delivered = await assigned.Service.DeliverOrderAsync(
            assigned.OrderNumber, ActorType.Staff);
        Assert.True(delivered.IsSuccess, delivered.ErrorMessage);
        Assert.True((await assigned.Service.SetCourierActiveAsync(
            assigned.CourierId, false)).IsSuccess);

        var result = await assigned.Service.CollectPaymentAsync(
            assigned.OrderNumber,
            new CollectPaymentRequest(assigned.FinalTotal, assigned.CourierId),
            ActorType.Staff);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
        var payment = await database.Payments.SingleAsync();
        Assert.Equal(PaymentStatus.Pending, payment.Status);
        Assert.Equal(0m, payment.AmountCollected);
        Assert.Null(payment.CollectedAt);
        Assert.Null(payment.CollectedBy);
        Assert.Equal(
            PaymentStatus.Pending,
            (await database.Orders.SingleAsync()).PaymentStatus);
    }

    [Fact]
    public async Task ReassigningCourierClearsPreviousDeliveryFailure()
    {
        await using var database = CreateDatabase();
        var assigned = await CreateAssignedInProgressOrderAsync(database);
        var reasonId = await AddDeliveryFailureReasonAsync(database);
        var failed = await assigned.Service.MarkDeliveryFailedAsync(
            assigned.OrderNumber, new DeliveryFailedRequest(reasonId), ActorType.Staff);
        Assert.True(failed.IsSuccess, failed.ErrorMessage);
        var replacement = await assigned.Service.CreateCourierAsync(
            new CreateCourierRequest("Replacement courier", "+201012345679"));
        Assert.True(replacement.IsSuccess, replacement.ErrorMessage);

        var reassigned = await assigned.Service.AssignCourierAsync(
            assigned.OrderNumber, replacement.Value!.Id, ActorType.Staff);

        Assert.True(reassigned.IsSuccess, reassigned.ErrorMessage);
        var delivery = await database.Deliveries.SingleAsync();
        Assert.Null(delivery.DeliveryFailedReasonId);
        Assert.Null(delivery.DeliveryFailedAt);
        Assert.Contains(
            await database.OrderChangeLogs.ToListAsync(),
            log => log.FieldChanged == "DeliveryFailureCleared");
    }

    [Fact]
    public async Task ReassignedDeliveryCanCompleteWithoutStaleFailureReason()
    {
        await using var database = CreateDatabase();
        var assigned = await CreateAssignedInProgressOrderAsync(database);
        var reasonId = await AddDeliveryFailureReasonAsync(database);
        var failed = await assigned.Service.MarkDeliveryFailedAsync(
            assigned.OrderNumber, new DeliveryFailedRequest(reasonId), ActorType.Staff);
        Assert.True(failed.IsSuccess, failed.ErrorMessage);
        var replacement = await assigned.Service.CreateCourierAsync(
            new CreateCourierRequest("Replacement courier", "+201012345679"));
        Assert.True(replacement.IsSuccess, replacement.ErrorMessage);
        var reassigned = await assigned.Service.AssignCourierAsync(
            assigned.OrderNumber, replacement.Value!.Id, ActorType.Staff);
        Assert.True(reassigned.IsSuccess, reassigned.ErrorMessage);

        var delivered = await assigned.Service.DeliverOrderAsync(
            assigned.OrderNumber, ActorType.Staff);

        Assert.True(delivered.IsSuccess, delivered.ErrorMessage);
        Assert.Null(delivered.Value!.DeliveryFailureReasonId);
        Assert.Null(delivered.Value.DeliveryFailedAt);
        Assert.NotNull(delivered.Value.DeliveredAt);
        Assert.Equal(
            OrderStatus.Completed,
            (await database.Orders.SingleAsync()).Status);
    }

    [Fact]
    public async Task SuccessfulDeliveryClearsPreviousFailureMetadata()
    {
        await using var database = CreateDatabase();
        var assigned = await CreateAssignedInProgressOrderAsync(database);
        var reasonId = await AddDeliveryFailureReasonAsync(database);
        var failed = await assigned.Service.MarkDeliveryFailedAsync(
            assigned.OrderNumber, new DeliveryFailedRequest(reasonId), ActorType.Staff);
        Assert.True(failed.IsSuccess, failed.ErrorMessage);

        var delivered = await assigned.Service.DeliverOrderAsync(
            assigned.OrderNumber, ActorType.Staff);

        Assert.True(delivered.IsSuccess, delivered.ErrorMessage);
        Assert.Null(delivered.Value!.DeliveryFailureReasonId);
        Assert.Null(delivered.Value.DeliveryFailedAt);
        Assert.NotNull(delivered.Value.DeliveredAt);
        Assert.Contains(
            await database.OrderChangeLogs.ToListAsync(),
            log => log.FieldChanged == "DeliveryFailureCleared");
        Assert.Equal(
            OrderStatus.Completed,
            (await database.Orders.SingleAsync()).Status);
    }

    [Fact]
    public async Task ScheduledSlotStartingInLessThanTwoHoursIsUnavailable()
    {
        await using var database = CreateDatabase();
        var localNow = CairoNow();
        var startTime = TimeOnly.FromDateTime(localNow.AddHours(1));
        var data = await SeedAsync(database, slotDate: Today(), slotStart: startTime);
        var service = CreateService(database);

        var result = await service.CreateOrderAsync(
            Request(data.Product.Id, DeliveryType.Scheduled, data.Slot.Id), null);

        Assert.False(result.IsSuccess);
        Assert.Equal("SLOT_UNAVAILABLE", result.ErrorCode);
    }

    [Fact]
    public async Task AvailableSlotsOmitsFullSlots()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, slotDate: Today().AddDays(1));
        data.Slot.ReservedCount = 10;
        data.Slot.IsFull = true;
        await database.SaveChangesAsync();
        var service = CreateService(database);

        var result = await service.GetAvailableSlotsAsync(data.Slot.SlotDate);

        Assert.True(result.IsSuccess);
        Assert.DoesNotContain(result.Value!, slot => slot.SlotId == data.Slot.Id);
    }

    [Fact]
    public async Task AvailableSlotsOmitsSlotsStartingInLessThanTwoHours()
    {
        await using var database = CreateDatabase();
        var startTime = TimeOnly.FromDateTime(CairoNow().AddHours(1));
        var data = await SeedAsync(database, slotDate: Today(), slotStart: startTime);
        var service = CreateService(database);

        var result = await service.GetAvailableSlotsAsync(data.Slot.SlotDate);

        Assert.True(result.IsSuccess);
        Assert.DoesNotContain(result.Value!, slot => slot.SlotId == data.Slot.Id);
    }

    [Fact]
    public async Task TrackingWithWrongPhoneReturnsNotFound()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var created = await service.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(created.IsSuccess);

        var tracked = await service.TrackOrderAsync(created.Value!.OrderNumber, "+201099999999");

        Assert.False(tracked.IsSuccess);
        Assert.Equal("NOT_FOUND", tracked.ErrorCode);
    }

    [Fact]
    public async Task PendingOrderCannotTransitionDirectlyToCompleted()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var created = await service.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(created.IsSuccess);

        var transition = await service.TransitionOrderStatusAsync(
            created.Value!.OrderNumber, OrderStatus.Completed, ActorType.Staff);

        Assert.False(transition.IsSuccess);
        Assert.Equal("CONFLICT", transition.ErrorCode);
    }

    [Fact]
    public async Task WeighedOrderStoresEstimateAndFixesActualPrice()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        var request = Request(data.Product.Id);
        request.Items = [new CartItemRequest(data.Product.Id, 1, 0.5m)];

        var created = await service.CreateOrderAsync(request, null);
        Assert.True(created.IsSuccess, created.ErrorMessage);
        Assert.Equal(50m, created.Value!.Items[0].EstimatedLineTotal);

        var fixedOrder = await service.FixOrderWeightAsync(
            created.Value.OrderNumber,
            new FixOrderWeightRequest(created.Value.Items[0].Id, 0.6m),
            ActorType.Staff);

        Assert.True(fixedOrder.IsSuccess, fixedOrder.ErrorMessage);
        Assert.Equal(60m, fixedOrder.Value!.Items[0].FinalLineTotal);
        Assert.Equal(85m, fixedOrder.Value.CurrentTotal);
        Assert.Equal(75m, fixedOrder.Value.EstimatedTotal);
        Assert.Equal(85m, fixedOrder.Value.FinalTotal);
    }

    [Theory]
    [InlineData(2)]
    [InlineData(3)]
    public async Task FixingWeighedOrderPriceIncludesItemQuantity(int quantity)
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        var request = Request(data.Product.Id);
        request.Items = [new CartItemRequest(data.Product.Id, quantity, 0.5m)];

        var created = await service.CreateOrderAsync(request, null);
        Assert.True(created.IsSuccess, created.ErrorMessage);
        Assert.Equal(50m * quantity, created.Value!.Items[0].EstimatedLineTotal);

        var fixedOrder = await service.FixOrderWeightAsync(
            created.Value.OrderNumber,
            new FixOrderWeightRequest(created.Value.Items[0].Id, 0.6m),
            ActorType.Staff);

        Assert.True(fixedOrder.IsSuccess, fixedOrder.ErrorMessage);
        Assert.Equal(60m * quantity, fixedOrder.Value!.Items[0].FinalLineTotal);
        Assert.Equal(60m * quantity + 25m, fixedOrder.Value.CurrentTotal);
        Assert.Equal(50m * quantity + 25m, fixedOrder.Value.EstimatedTotal);
        Assert.Equal(60m * quantity + 25m, fixedOrder.Value.FinalTotal);
    }

    [Fact]
    public async Task CustomerCannotCancelAfterOrderLeavesPendingConfirmation()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var request = Request(data.Product.Id);
        var created = await service.CreateOrderAsync(request, null);
        Assert.True(created.IsSuccess);

        var confirmed = await service.ConfirmOrderAsync(created.Value!.OrderNumber, ActorType.Staff);
        Assert.True(confirmed.IsSuccess);
        var cancellation = await service.CancelCustomerOrderAsync(
            confirmed.Value!.OrderNumber, request.Phone);

        Assert.False(cancellation.IsSuccess);
        Assert.Equal("CONFLICT", cancellation.ErrorCode);
    }

    [Fact]
    public async Task CustomWeighedAmountIsAcceptedWithDiscountedEstimate()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        data.Product.DiscountPercent = 20m;
        await database.SaveChangesAsync();
        var service = CreateService(database);
        const string phone = "+201012345678";

        var cart = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, 0.3m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var item = Assert.Single(cart.Value!.Items);
        Assert.Equal(0.3m, item.WeightKg);
        Assert.Equal(80m, item.PricePerUnit);
        Assert.Equal(24m, item.EstimatedLineTotal);
    }

    [Fact]
    public async Task PresetWeighedPackIsStillAccepted()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        var cart = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, 0.5m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var item = Assert.Single(cart.Value!.Items);
        Assert.Equal(0.5m, item.WeightKg);
        Assert.Equal(50m, item.EstimatedLineTotal);
    }

    [Theory]
    [InlineData(0d)]
    [InlineData(-1d)]
    [InlineData(0.05d)]
    [InlineData(11d)]
    public async Task OutOfRangeCustomWeighedAmountIsRejected(double weightKg)
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        var cart = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, (decimal)weightKg));

        Assert.False(cart.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", cart.ErrorCode);
        Assert.Contains("الوزن", cart.ErrorMessage);
        Assert.Empty(await database.CartItems.ToListAsync());
    }

    [Fact]
    public async Task CustomWeighedAmountRespectsConfiguredBounds()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        data.Product.MinWeightKg = 0.2m;
        data.Product.MaxWeightKg = 1m;
        await database.SaveChangesAsync();
        var service = CreateService(database);
        const string phone = "+201012345678";

        var accepted = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, 0.75m));
        Assert.True(accepted.IsSuccess, accepted.ErrorMessage);

        // 2 kg is a valid preset in the global rules, but this product's
        // configured maximum is 1 kg, so the custom amount is out of bounds.
        var rejected = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, 2m));
        Assert.False(rejected.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", rejected.ErrorCode);
    }

    [Fact]
    public async Task PresetAndCustomWeightsCreateIndependentCartLines()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        await service.AddCartItemAsync(null, phone, new CartItemRequest(data.Product.Id, 1, 0.5m));
        var cart = await service.AddCartItemAsync(
            null, phone, new CartItemRequest(data.Product.Id, 1, 0.3m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        Assert.Equal(2, cart.Value!.Items.Count);
        Assert.Contains(cart.Value.Items, item => item.WeightKg == 0.5m);
        Assert.Contains(cart.Value.Items, item => item.WeightKg == 0.3m);
    }

    [Fact]
    public async Task SameModeAndUnitIncrementsOneLine()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.25m));
        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.25m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var item = Assert.Single(cart.Value!.Items);
        Assert.Equal(2, item.Quantity);
        Assert.Equal(SelectionMode.Weight, item.SelectionMode);
        Assert.Equal(0.25m, item.SelectionUnitValue);
        Assert.Equal(0.25m, item.WeightKg);
        Assert.Equal(0.5m, item.TotalWeightKg);
        Assert.Equal(50m, item.EstimatedLineTotal);
    }

    [Fact]
    public async Task DifferentUnitCreatesSecondLine()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.25m));
        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.5m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        Assert.Equal(2, cart.Value!.Items.Count);
        Assert.Contains(cart.Value.Items, item => item.SelectionUnitValue == 0.25m);
        Assert.Contains(cart.Value.Items, item => item.SelectionUnitValue == 0.5m);
    }

    [Fact]
    public async Task DifferentModeCreatesSecondLine()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        var service = CreateService(database);
        const string phone = "+201012345678";

        await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.25m));
        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Amount, 50m));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        Assert.Equal(2, cart.Value!.Items.Count);
        Assert.Contains(cart.Value.Items, item => item.SelectionMode == SelectionMode.Weight);
        var amountLine = Assert.Single(
            cart.Value.Items, item => item.SelectionMode == SelectionMode.Amount);
        Assert.Equal(50m, amountLine.SelectionUnitValue);
        Assert.Equal(0.5m, amountLine.WeightKg);
        Assert.Equal(50m, amountLine.EstimatedLineTotal);
    }

    [Fact]
    public async Task AmountLineTotalsStayExact()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        // 120 EGP/kg does not divide 50 evenly, so a derived weight × price
        // would drift (0.42 × 120 = 50.4) — the amount line must stay exact.
        data.Product.PricePerUnit = 120m;
        await database.SaveChangesAsync();
        var service = CreateService(database);
        const string phone = "+201012345678";

        var added = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Amount, 50m));
        Assert.True(added.IsSuccess, added.ErrorMessage);
        var line = Assert.Single(added.Value!.Items);
        Assert.Equal(50m, line.EstimatedLineTotal);
        Assert.Equal(0.42m, line.WeightKg);

        var updated = await service.UpdateCartItemAsync(
            null, phone, line.Id, new UpdateCartItemRequest(2));

        Assert.True(updated.IsSuccess, updated.ErrorMessage);
        var bumped = Assert.Single(updated.Value!.Items);
        Assert.Equal(2, bumped.Quantity);
        Assert.Equal(100m, bumped.EstimatedLineTotal);
        Assert.Equal(0.84m, bumped.TotalWeightKg);
    }

    [Fact]
    public async Task WeightBeyondMaxIsRejected()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        data.Product.MaxWeightKg = 1m;
        await database.SaveChangesAsync();
        var service = CreateService(database);
        const string phone = "+201012345678";

        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 2m));

        Assert.False(cart.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", cart.ErrorCode);
        Assert.Contains("الوزن", cart.ErrorMessage);
        Assert.Empty(await database.CartItems.ToListAsync());
    }

    [Fact]
    public async Task LegacyWeighedRowWithoutSelectionRendersAsWeight()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        const string phone = "+201012345678";
        database.Carts.Add(new Cart
        {
            GuestPhone = phone,
            Items =
            {
                new CartItem
                {
                    ProductId = data.Product.Id,
                    Qty = 2,
                    RequestedWeightKg = 0.3m,
                    EstimatedPrice = 60m
                }
            }
        });
        await database.SaveChangesAsync();
        var service = CreateService(database);

        var cart = await service.GetCartAsync(null, phone);

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var item = Assert.Single(cart.Value!.Items);
        Assert.Equal(SelectionMode.Weight, item.SelectionMode);
        Assert.Equal(0.3m, item.SelectionUnitValue);
        Assert.Equal(0.3m, item.WeightKg);
        Assert.Equal(0.6m, item.TotalWeightKg);
        Assert.Equal(60m, item.EstimatedLineTotal);
    }

    [Fact]
    public async Task PieceLineCountsPiecesAndMerges()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        const string phone = "+201012345678";

        await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Piece));
        var cart = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 2, null, null, SelectionMode.Piece));

        Assert.True(cart.IsSuccess, cart.ErrorMessage);
        var item = Assert.Single(cart.Value!.Items);
        Assert.Equal(3, item.Quantity);
        Assert.Equal(SelectionMode.Piece, item.SelectionMode);
        Assert.Equal(1m, item.SelectionUnitValue);
        Assert.Null(item.WeightKg);
        Assert.Null(item.TotalWeightKg);
        Assert.Equal(300m, item.EstimatedLineTotal);
    }

    [Fact]
    public async Task UpdateRejectsWeightBeyondMax()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database, weighed: true);
        data.Product.MaxWeightKg = 1m;
        await database.SaveChangesAsync();
        var service = CreateService(database);
        const string phone = "+201012345678";
        var added = await service.AddCartItemAsync(null, phone, new CartItemRequest(
            data.Product.Id, 1, null, null, SelectionMode.Weight, 0.5m));
        var line = Assert.Single(added.Value!.Items);

        var updated = await service.UpdateCartItemAsync(null, phone, line.Id,
            new UpdateCartItemRequest(3, null, null, SelectionMode.Weight, 0.5m));

        Assert.True(updated.IsSuccess, updated.ErrorMessage);
        var bumped = Assert.Single(updated.Value!.Items);
        Assert.Equal(3, bumped.Quantity);
        Assert.Equal(0.5m, bumped.WeightKg);
        Assert.Equal(1.5m, bumped.TotalWeightKg);

        var rejected = await service.UpdateCartItemAsync(null, phone, line.Id,
            new UpdateCartItemRequest(1, null, null, SelectionMode.Weight, 2m));
        Assert.False(rejected.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", rejected.ErrorCode);
        Assert.Contains("الوزن", rejected.ErrorMessage);
    }

    [Fact]
    public async Task CancellingOrderAsStaffRecordsStaffActor()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var created = await service.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(created.IsSuccess, created.ErrorMessage);

        var cancelled = await service.CancelAdminOrderAsync(
            created.Value!.OrderNumber, "المنتج خلص", ActorType.Staff);

        Assert.True(cancelled.IsSuccess, cancelled.ErrorMessage);
        Assert.Equal(ActorType.Staff, cancelled.Value!.CancelledBy);
        Assert.Equal(ActorType.Staff, (await database.Orders.SingleAsync()).CancelledBy);
        Assert.All(
            await database.OrderStatusHistory.ToListAsync(),
            history => Assert.Equal(ActorType.Staff, history.ChangedBy));
        Assert.All(
            await database.OrderChangeLogs.ToListAsync(),
            log => Assert.Equal(ActorType.Staff, log.ChangedBy));
    }

    [Fact]
    public async Task CancellingOrderAsCustomerRecordsCustomerActor()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var request = Request(data.Product.Id);
        var created = await service.CreateOrderAsync(request, null);
        Assert.True(created.IsSuccess, created.ErrorMessage);

        var cancelled = await service.CancelCustomerOrderAsync(
            created.Value!.OrderNumber, request.Phone);

        Assert.True(cancelled.IsSuccess, cancelled.ErrorMessage);
        Assert.Equal(ActorType.Customer, cancelled.Value!.CancelledBy);
        Assert.Equal(ActorType.Customer, (await database.Orders.SingleAsync()).CancelledBy);
        Assert.All(
            await database.OrderStatusHistory.ToListAsync(),
            history => Assert.Equal(ActorType.Customer, history.ChangedBy));
    }

    [Fact]
    public async Task OrderDtoRoundTripsPaymentMethodAndCancelledBy()
    {
        await using var database = CreateDatabase();
        var data = await SeedAsync(database);
        var service = CreateService(database);
        var request = Request(data.Product.Id);
        var created = await service.CreateOrderAsync(request, null);
        Assert.True(created.IsSuccess, created.ErrorMessage);

        Assert.Equal(PaymentMethod.CashOnDelivery, created.Value!.PaymentMethod);
        Assert.Null(created.Value.CancelledBy);

        var cancelled = await service.CancelCustomerOrderAsync(
            created.Value.OrderNumber, request.Phone);

        Assert.True(cancelled.IsSuccess, cancelled.ErrorMessage);
        Assert.Equal(PaymentMethod.CashOnDelivery, cancelled.Value!.PaymentMethod);
        Assert.Equal(ActorType.Customer, cancelled.Value.CancelledBy);
    }

    private static OrderingTestDbContext CreateDatabase(string? databaseName = null)
    {
        var options = new DbContextOptionsBuilder<OrderingTestDbContext>()
            .UseInMemoryDatabase(databaseName ?? Guid.NewGuid().ToString())
            .Options;
        return new OrderingTestDbContext(options);
    }

    private static OrderingService CreateService(OrderingTestDbContext database) =>
        new(database, new TestNotificationSettings("test-admin-chat"),
            new FixedTimeProvider(UtcNow()));

    private sealed record TestNotificationSettings(string? AdminChatId)
        : ITelegramNotificationSettings;

    private sealed class FailedTelegramSender : ITelegramSender
    {
        public Task<TelegramSendResult> SendAsync(
            string chatId,
            string message,
            CancellationToken cancellationToken = default) =>
            Task.FromResult(TelegramSendResult.Failure("not configured"));
    }

    private static DeliveryService CreateDeliveryService(OrderingTestDbContext database) =>
        new(database, CreateService(database), new FixedTimeProvider(UtcNow()));

    private static async Task<(
        string OrderNumber,
        decimal FinalTotal,
        int CourierId,
        DeliveryService Service)> CreateAssignedInProgressOrderAsync(
            OrderingTestDbContext database)
    {
        var data = await SeedAsync(database);
        var ordering = CreateService(database);
        var created = await ordering.CreateOrderAsync(Request(data.Product.Id), null);
        Assert.True(created.IsSuccess, created.ErrorMessage);
        var confirmed = await ordering.ConfirmOrderAsync(
            created.Value!.OrderNumber, ActorType.Staff);
        Assert.True(confirmed.IsSuccess, confirmed.ErrorMessage);
        var delivery = CreateDeliveryService(database);
        var courier = await delivery.CreateCourierAsync(
            new CreateCourierRequest("Test courier", "+201012345678"));
        Assert.True(courier.IsSuccess, courier.ErrorMessage);
        var assigned = await delivery.AssignCourierAsync(
            created.Value.OrderNumber, courier.Value!.Id, ActorType.Staff);
        Assert.True(assigned.IsSuccess, assigned.ErrorMessage);
        var order = await database.Orders.SingleAsync(
            candidate => candidate.OrderNumber == created.Value.OrderNumber);

        return (
            order.OrderNumber,
            order.FinalTotal!.Value,
            courier.Value.Id,
            delivery);
    }

    private static async Task<int> AddDeliveryFailureReasonAsync(
        OrderingTestDbContext database)
    {
        var reason = new DeliveryFailureReason { ReasonAr = "سبب اختبار", IsActive = true };
        database.DeliveryFailureReasons.Add(reason);
        await database.SaveChangesAsync();
        return reason.Id;
    }

    private static async Task<SeedData> SeedAsync(
        OrderingTestDbContext database,
        bool productAvailable = true,
        bool weighed = false,
        DateOnly? slotDate = null,
        TimeOnly? slotStart = null,
        int slotCapacity = 10)
    {
        var zone = new Zone { Name = "Test zone", DeliveryFee = 25m, IsActive = true };
        var category = new Category { NameAr = "تصنيف", SortOrder = 1, IsActive = true };
        var product = new Product
        {
            NameAr = "منتج اختبار",
            Category = category,
            CategoryId = 1,
            PricingType = weighed ? PricingType.Weighed : PricingType.Fixed,
            Unit = weighed ? ProductUnit.Kg : ProductUnit.Piece,
            PricePerUnit = 100m,
            IsActive = true,
            IsAvailable = productAvailable
        };
        if (weighed)
        {
            product.WeightOptions.Add(new ProductWeightOption
            {
                WeightKg = 0.5m,
                IsActive = true
            });
        }

        var template = new DeliverySlotTemplate
        {
            Label = "14:00 - 16:00",
            StartTime = slotStart ?? new TimeOnly(14, 0),
            EndTime = (slotStart ?? new TimeOnly(14, 0)).AddHours(2),
            MaxOrdersPerSlot = slotCapacity,
            IsActive = true
        };
        var slot = new DeliverySlotInstance
        {
            Template = template,
            SlotDate = slotDate ?? Today().AddDays(1),
            ReservedCount = 0,
            IsFull = false
        };
        database.Zones.Add(zone);
        database.Categories.Add(category);
        database.Products.Add(product);
        database.StoreSettings.Add(new StoreSettings
        {
            FreeDeliveryEnabled = false,
            FreeDeliveryThreshold = 500m
        });
        database.DeliverySlotTemplates.Add(template);
        database.DeliverySlotInstances.Add(slot);
        await database.SaveChangesAsync();
        return new SeedData(product, zone, slot);
    }

    private static CreateOrderRequest Request(
        int productId,
        DeliveryType deliveryType = DeliveryType.Asap,
        int? slotId = null) =>
        new()
        {
            Phone = "+201012345678",
            Name = "Test customer",
            Address = new OrderAddressRequest { ZoneId = 1, Details = "Test address" },
            DeliveryType = deliveryType,
            SlotId = slotId,
            Items = [new CartItemRequest(productId, 1)]
        };

    private static DateTimeOffset UtcNow()
    {
        var local = DateTime.SpecifyKind(
            new DateTime(2026, 12, 2, 8, 0, 0), DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(local, CairoTimeZone);
    }

    private static DateTime CairoNow() =>
        TimeZoneInfo.ConvertTimeFromUtc(UtcNow().UtcDateTime, CairoTimeZone);

    private static DateOnly Today() => DateOnly.FromDateTime(CairoNow());

    private static TimeZoneInfo CairoTimeZone
    {
        get
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById("Africa/Cairo");
            }
            catch (TimeZoneNotFoundException)
            {
                return TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");
            }
        }
    }

    private sealed record SeedData(
        Product Product,
        Zone Zone,
        DeliverySlotInstance Slot);

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}

internal sealed class OrderingTestDbContext(
    DbContextOptions<OrderingTestDbContext> options)
    : DbContext(options), IOrderingDbContext
{
    private static int _nextOrderNumber;

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Address> Addresses => Set<Address>();
    public DbSet<PhoneVerification> PhoneVerifications => Set<PhoneVerification>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<LoginAttempt> LoginAttempts => Set<LoginAttempt>();
    public DbSet<AdminUser> AdminUsers => Set<AdminUser>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductWeightOption> ProductWeightOptions => Set<ProductWeightOption>();
    public DbSet<Cart> Carts => Set<Cart>();
    public DbSet<CartItem> CartItems => Set<CartItem>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistory => Set<OrderStatusHistory>();
    public DbSet<OrderChangeLog> OrderChangeLogs => Set<OrderChangeLog>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<StoreSettings> StoreSettings => Set<StoreSettings>();
    public DbSet<DeliverySlotTemplate> DeliverySlotTemplates => Set<DeliverySlotTemplate>();
    public DbSet<DeliverySlotInstance> DeliverySlotInstances => Set<DeliverySlotInstance>();
    public DbSet<Courier> Couriers => Set<Courier>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<DeliveryFailureReason> DeliveryFailureReasons => Set<DeliveryFailureReason>();
    public DbSet<MarketPlatform.Domain.Delivery.Delivery> Deliveries =>
        Set<MarketPlatform.Domain.Delivery.Delivery>();
    public DbSet<TelegramNotification> TelegramNotifications => Set<TelegramNotification>();

    public Task<IOrderingTransaction> BeginOrderingTransactionAsync(
        CancellationToken cancellationToken = default) =>
        Task.FromResult<IOrderingTransaction>(new NoopOrderingTransaction());

    public Task LockSlotTemplateAsync(
        int templateId,
        CancellationToken cancellationToken = default) => Task.CompletedTask;

    public Task<int> NextOrderNumberAsync(
        int year,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(Interlocked.Increment(ref _nextOrderNumber));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ProductWeightOption>()
            .HasKey(option => new { option.ProductId, option.WeightKg });
        modelBuilder.Entity<Cart>()
            .HasMany(cart => cart.Items).WithOne()
            .HasForeignKey(item => item.CartId);
        modelBuilder.Entity<Order>()
            .HasMany(order => order.Items).WithOne()
            .HasForeignKey(item => item.OrderId);
        modelBuilder.Entity<DeliverySlotInstance>()
            .HasOne(instance => instance.Template).WithMany()
            .HasForeignKey(instance => instance.TemplateId);
        modelBuilder.Entity<Order>()
            .HasOne(order => order.Customer).WithMany(customer => customer.Orders)
            .HasForeignKey(order => order.CustomerId);
        modelBuilder.Entity<TelegramNotification>()
            .HasOne(notification => notification.Order).WithOne()
            .HasForeignKey<TelegramNotification>(notification => notification.OrderId);
    }

    private sealed class NoopOrderingTransaction : IOrderingTransaction
    {
        public Task CommitAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RollbackAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
