namespace MarketPlatform.Domain.Catalog;

/// <summary>
/// Selling unit of a product. Serialized as its numeric value on the wire.
/// </summary>
public enum ProductUnit
{
    Piece = 0,
    Kg = 1,
    Liter = 2,
    Pack = 3
}
