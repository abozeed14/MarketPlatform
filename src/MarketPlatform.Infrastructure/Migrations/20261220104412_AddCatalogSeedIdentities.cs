using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCatalogSeedIdentities : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CatalogCategorySeedIdentities",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    SeedNameAr = table.Column<string>(type: "text", nullable: false),
                    CategoryId = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CatalogCategorySeedIdentities", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CatalogCategorySeedIdentities_Categories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "Categories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CatalogProductSeedIdentities",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    SeedCategoryNameAr = table.Column<string>(type: "text", nullable: false),
                    SeedNameAr = table.Column<string>(type: "text", nullable: false),
                    ProductId = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CatalogProductSeedIdentities", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CatalogProductSeedIdentities_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CatalogCategorySeedIdentities_CategoryId",
                table: "CatalogCategorySeedIdentities",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_CatalogCategorySeedIdentities_SeedNameAr",
                table: "CatalogCategorySeedIdentities",
                column: "SeedNameAr",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CatalogProductSeedIdentities_ProductId",
                table: "CatalogProductSeedIdentities",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_CatalogProductSeedIdentities_SeedCategoryNameAr_SeedNameAr",
                table: "CatalogProductSeedIdentities",
                columns: new[] { "SeedCategoryNameAr", "SeedNameAr" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CatalogCategorySeedIdentities");

            migrationBuilder.DropTable(
                name: "CatalogProductSeedIdentities");
        }
    }
}
