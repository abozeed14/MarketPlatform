using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MarketPlatform.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddProductSearchName : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterDatabase()
                .Annotation("Npgsql:PostgresExtension:pg_trgm", ",,");

            migrationBuilder.AddColumn<string>(
                name: "SearchName",
                table: "Products",
                type: "text",
                nullable: false,
                defaultValue: "");

            // Backfill existing rows so the whole catalog is searchable immediately.
            // Mirrors ArabicTextNormalizer.Normalize: fold ة→ه, ى→ي, إ/أ/آ→ا; drop
            // diacritics (\u064B-\u065F) and tatweel (\u0640); collapse whitespace; lowercase.
            migrationBuilder.Sql(
                "UPDATE \"Products\" SET \"SearchName\" = trim(regexp_replace(regexp_replace(" +
                "translate(lower(\"NameAr\"), U&'\\0629\\0649\\0625\\0623\\0622', U&'\\0647\\064A\\0627\\0627\\0627'), " +
                "U&'[\\064B-\\065F\\0670\\0640]', '', 'g'), '\\s+', ' ', 'g')) " +
                "WHERE \"SearchName\" = '';");

            migrationBuilder.CreateIndex(
                name: "IX_Products_SearchName",
                table: "Products",
                column: "SearchName")
                .Annotation("Npgsql:IndexMethod", "gin")
                .Annotation("Npgsql:IndexOperators", new[] { "gin_trgm_ops" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Products_SearchName",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "SearchName",
                table: "Products");

            migrationBuilder.AlterDatabase()
                .OldAnnotation("Npgsql:PostgresExtension:pg_trgm", ",,");
        }
    }
}
