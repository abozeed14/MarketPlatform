/**
 * Wire enums.
 *
 * The API has no `JsonStringEnumConverter` (verified in `Program.cs` and
 * `OrderingApiTests.cs`, which posts `deliveryType = 0` and reads `status`
 * with `GetInt32()`), so System.Text.Json writes these as numbers. Keep the
 * numeric values aligned with `MarketPlatform.Domain.Common.Enums`.
 */
export enum PricingType {
  Fixed = 0,
  Weighed = 1,
}

export enum DeliveryType {
  Asap = 0,
  Scheduled = 1,
}

export enum OrderStatus {
  PendingConfirmation = 0,
  Scheduled = 1,
  InProgress = 2,
  Completed = 3,
  Cancelled = 4,
}

export enum PaymentStatus {
  Pending = 0,
  Paid = 1,
  Failed = 2,
}

export enum TelegramNotificationStatus {
  Sent = 0,
  Failed = 1,
  Retried = 2,
  Pending = 3,
}
