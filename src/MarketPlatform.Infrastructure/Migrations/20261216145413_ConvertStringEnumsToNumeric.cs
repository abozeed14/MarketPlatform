﻿using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ConvertStringEnumsToNumeric : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Products.Unit -> ProductUnit (Piece=0, Kg=1, Liter=2, Pack=3).
            // Dev data also contained the typo 'Kg3', mapped to Kg (1).
            migrationBuilder.Sql("""
                ALTER TABLE "Products" ALTER COLUMN "Unit" TYPE integer USING (
                    CASE "Unit"
                        WHEN 'Piece' THEN 0
                        WHEN 'Kg' THEN 1
                        WHEN 'Kg3' THEN 1
                        WHEN 'Liter' THEN 2
                        ELSE 0
                    END);
                """);

            // Orders.PaymentMethod -> PaymentMethod (CashOnDelivery=0).
            migrationBuilder.Sql("""
                ALTER TABLE "Orders" ALTER COLUMN "PaymentMethod" TYPE integer USING (
                    CASE "PaymentMethod"
                        WHEN 'CashOnDelivery' THEN 0
                        ELSE 0
                    END);
                """);

            // Orders.CancelledBy -> ActorType (nullable).
            // Known legacy controller actors ("Admin:N"/"Staff:N") map to Staff (2).
            migrationBuilder.Sql("""
                ALTER TABLE "Orders" ALTER COLUMN "CancelledBy" TYPE integer USING (
                    CASE
                        WHEN "CancelledBy" IS NULL THEN NULL
                        WHEN "CancelledBy" = 'Customer' THEN 1
                        WHEN "CancelledBy" = 'Courier' THEN 3
                        WHEN "CancelledBy" = 'Staff' OR "CancelledBy" LIKE 'Staff:%' OR "CancelledBy" LIKE 'Admin:%' THEN 2
                        ELSE 0
                    END);
                """);

            // OrderStatusHistory.ChangedBy -> ActorType.
            migrationBuilder.Sql("""
                ALTER TABLE "OrderStatusHistory" ALTER COLUMN "ChangedBy" TYPE integer USING (
                    CASE
                        WHEN "ChangedBy" = 'Customer' THEN 1
                        WHEN "ChangedBy" = 'Courier' THEN 3
                        WHEN "ChangedBy" = 'Staff' OR "ChangedBy" LIKE 'Staff:%' OR "ChangedBy" LIKE 'Admin:%' THEN 2
                        ELSE 0
                    END);
                """);

            // OrderChangeLogs.ChangedBy -> ActorType.
            migrationBuilder.Sql("""
                ALTER TABLE "OrderChangeLogs" ALTER COLUMN "ChangedBy" TYPE integer USING (
                    CASE
                        WHEN "ChangedBy" = 'Customer' THEN 1
                        WHEN "ChangedBy" = 'Courier' THEN 3
                        WHEN "ChangedBy" = 'Staff' OR "ChangedBy" LIKE 'Staff:%' OR "ChangedBy" LIKE 'Admin:%' THEN 2
                        ELSE 0
                    END);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                ALTER TABLE "Products" ALTER COLUMN "Unit" TYPE text USING (
                    CASE "Unit"
                        WHEN 1 THEN 'Kg'
                        WHEN 2 THEN 'Liter'
                        WHEN 3 THEN 'Pack'
                        ELSE 'Piece'
                    END);
                """);

            migrationBuilder.Sql("""
                ALTER TABLE "Orders" ALTER COLUMN "PaymentMethod" TYPE text USING ('CashOnDelivery');
                """);

            migrationBuilder.Sql("""
                ALTER TABLE "Orders" ALTER COLUMN "CancelledBy" TYPE text USING (
                    CASE "CancelledBy"
                        WHEN 0 THEN 'System'
                        WHEN 1 THEN 'Customer'
                        WHEN 2 THEN 'Staff'
                        WHEN 3 THEN 'Courier'
                        ELSE NULL
                    END);
                """);

            migrationBuilder.Sql("""
                ALTER TABLE "OrderStatusHistory" ALTER COLUMN "ChangedBy" TYPE text USING (
                    CASE "ChangedBy"
                        WHEN 0 THEN 'System'
                        WHEN 1 THEN 'Customer'
                        WHEN 2 THEN 'Staff'
                        WHEN 3 THEN 'Courier'
                        ELSE 'System'
                    END);
                """);

            migrationBuilder.Sql("""
                ALTER TABLE "OrderChangeLogs" ALTER COLUMN "ChangedBy" TYPE text USING (
                    CASE "ChangedBy"
                        WHEN 0 THEN 'System'
                        WHEN 1 THEN 'Customer'
                        WHEN 2 THEN 'Staff'
                        WHEN 3 THEN 'Courier'
                        ELSE 'System'
                    END);
                """);
        }
    }
}
