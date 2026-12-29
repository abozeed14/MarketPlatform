// Shared presentational UI (used by both apps). No HTTP, no business logic.
export { provideIcons } from './lucide-icons';
export { QuantityStepper, type StepperVariant } from './quantity-stepper/quantity-stepper';
export {
  ProductCard,
  type ProductCardSize,
  type ProductCardQuantityChange,
  type ProductLineSnapshot,
} from './product-card/product-card';
export {
  ProductGrid,
  type ProductQuantityChange,
  type ProductPickChange,
} from './product-grid/product-grid';
export { ProductRail } from './product-rail/product-rail';
export { RailTrack } from './product-rail/rail-track';
export { CardAddControl } from './card-add-control/card-add-control';
export { WeightPricePicker } from './weight-price-picker/weight-price-picker';
export {
  type WeightMode,
  type WeightPricePick,
  DEFAULT_MAX_WEIGHT_KG,
  DEFAULT_MIN_WEIGHT_KG,
  defaultPick,
  isPickValid,
  normalizeAmountText,
  parseAmount,
  pickSelection,
  pickWeightKg,
} from './weight-price-picker/weighed-selection';
export { HeroCarousel, type HeroSlide } from './hero-carousel/hero-carousel';
export { CartBar } from './cart-bar/cart-bar';
export { GuestPhonePrompt } from './guest-phone-prompt/guest-phone-prompt';
export {
  SelectControl,
  type SelectOption,
  type SelectVariant,
} from './select-control/select-control';
