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

/**
 * Order of a product list / search result. `Popular` is the default and ranks
 * by non-cancelled order-line count (the "Most Requested" definition), then
 * availability, then name. Mirrors `MarketPlatform.Application.Catalog.ProductSort`.
 */
export enum ProductSort {
  Popular = 0,
  PriceAsc = 1,
  PriceDesc = 2,
}

/**
 * How the customer picked a cart line: a plain piece count, a weight in kg, or
 * an amount in EGP. Mirrors `MarketPlatform.Domain.Common.SelectionMode`.
 */
export enum SelectionMode {
  Piece = 0,
  Weight = 1,
  Amount = 2,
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

/** Selling unit of a product. Mirrors `MarketPlatform.Domain.Catalog.ProductUnit`. */
export enum ProductUnit {
  Piece = 0,
  Kg = 1,
  Liter = 2,
  Pack = 3,
}

/** How an order is paid. Only cash on delivery exists in the MVP. */
export enum PaymentMethod {
  CashOnDelivery = 0,
}

/** Who performed an order action (status change, edit, cancellation). */
export enum ActorType {
  System = 0,
  Customer = 1,
  Staff = 2,
  Courier = 3,
}
