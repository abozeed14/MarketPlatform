using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCartItemSelection : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "SelectionMode",
                table: "CartItems",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "SelectionUnitValue",
                table: "CartItems",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SelectionMode",
                table: "CartItems");

            migrationBuilder.DropColumn(
                name: "SelectionUnitValue",
                table: "CartItems");
        }
    }
}
