using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddUniqueDeliveryPerOrder : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Deliveries_OrderId",
                table: "Deliveries",
                column: "OrderId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Deliveries_OrderId",
                table: "Deliveries");
        }
    }
}
