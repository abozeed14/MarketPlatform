-- MarketPlatform — development seed images (DEV DATABASE ONLY)
--
-- These statements back-fill the optional category images for the
-- development category set (خضار وفاكهة / ألبان وأجبان / مخبوزات / مشروبات).
-- They are safe to re-run (idempotent, keyed by the Arabic category name) and
-- must only ever be applied to the development database, never production.
--
-- Apply with:
--   psql "<development-connection-string>" -f market-platform-dev-seed.sql

UPDATE "Categories"
SET "ImageUrl" = 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=800&q=80'
WHERE "NameAr" = 'خضار وفاكهة';

UPDATE "Categories"
SET "ImageUrl" = 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=800&q=80'
WHERE "NameAr" = 'ألبان وأجبان';

UPDATE "Categories"
SET "ImageUrl" = 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=800&q=80'
WHERE "NameAr" = 'مخبوزات';

UPDATE "Categories"
SET "ImageUrl" = 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=800&q=80'
WHERE "NameAr" = 'مشروبات';
