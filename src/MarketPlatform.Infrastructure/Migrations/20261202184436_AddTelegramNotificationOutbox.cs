using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddTelegramNotificationOutbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "MessageText",
                table: "TelegramNotifications",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "NextRetryAt",
                table: "TelegramNotifications",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RetryCount",
                table: "TelegramNotifications",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_TelegramNotifications_OrderId",
                table: "TelegramNotifications",
                column: "OrderId",
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_TelegramNotifications_Orders_OrderId",
                table: "TelegramNotifications",
                column: "OrderId",
                principalTable: "Orders",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_TelegramNotifications_Orders_OrderId",
                table: "TelegramNotifications");

            migrationBuilder.DropIndex(
                name: "IX_TelegramNotifications_OrderId",
                table: "TelegramNotifications");

            migrationBuilder.DropColumn(
                name: "MessageText",
                table: "TelegramNotifications");

            migrationBuilder.DropColumn(
                name: "NextRetryAt",
                table: "TelegramNotifications");

            migrationBuilder.DropColumn(
                name: "RetryCount",
                table: "TelegramNotifications");
        }
    }
}
