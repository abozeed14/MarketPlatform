// Shared presentational UI (used by both apps). No HTTP, no business logic.
export { provideIcons } from './lucide-icons';
export { QuantityStepper, type StepperVariant } from './quantity-stepper/quantity-stepper';
export { ProductCard, type ProductCardSize } from './product-card/product-card';
export {
  ProductGrid,
  type ProductQuantityChange,
  type ProductWeightChange,
} from './product-grid/product-grid';
export { ProductRail } from './product-rail/product-rail';
export {
  CustomAmountSheet,
  type CustomAmountSelection,
} from './custom-amount-sheet/custom-amount-sheet';
export { HeroCarousel, type HeroSlide } from './hero-carousel/hero-carousel';
export { CartBar } from './cart-bar/cart-bar';
export { GuestPhonePrompt } from './guest-phone-prompt/guest-phone-prompt';
