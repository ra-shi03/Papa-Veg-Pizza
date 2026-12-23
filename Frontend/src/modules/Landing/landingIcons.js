import {
  Leaf, Flame, Bike, Gift, Star, Clock, ShieldCheck, Heart, Pizza, Sparkles, Truck, Award, MapPin,
  ChefHat, Utensils, Salad, Cookie, Wheat, Soup, Timer, Percent, Smartphone, Package,
} from "lucide-react";

// The icons the super admin can pick for a feature card. The key is what is saved.
export const LANDING_ICONS = {
  Leaf, Flame, Bike, Gift, Star, Clock, ShieldCheck, Heart, Pizza, Sparkles, Truck, Award, MapPin,
  ChefHat, Utensils, Salad, Cookie, Wheat, Soup, Timer, Percent, Smartphone, Package,
};

export const iconFor = (name) => LANDING_ICONS[name] || Star;
