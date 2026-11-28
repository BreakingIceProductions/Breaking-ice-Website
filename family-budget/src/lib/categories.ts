/** Default household categories, seeded the first time a family is created. */

export type CategoryKind = "expense" | "income";

export interface CategorySeed {
  key: string;
  name: string;
  icon: string;
  color: SystemColor;
  kind: CategoryKind;
  hint: string; // helps the receipt reader pick the right one
}

export type SystemColor =
  | "red" | "orange" | "yellow" | "green" | "mint" | "teal" | "cyan"
  | "blue" | "indigo" | "purple" | "pink" | "brown" | "gray";

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  { key: "housing", name: "Housing", icon: "House", color: "blue", kind: "expense", hint: "rent, mortgage, HOA dues, property tax" },
  { key: "utilities", name: "Utilities", icon: "Zap", color: "yellow", kind: "expense", hint: "electric, gas, water, sewer, trash" },
  { key: "internet", name: "Internet & Phone", icon: "Wifi", color: "cyan", kind: "expense", hint: "internet, mobile phone, cable TV" },
  { key: "groceries", name: "Groceries", icon: "ShoppingCart", color: "green", kind: "expense", hint: "supermarkets, grocery stores, warehouse clubs food" },
  { key: "dining", name: "Dining Out", icon: "Utensils", color: "orange", kind: "expense", hint: "restaurants, cafes, coffee, takeout, food delivery" },
  { key: "transport", name: "Transportation", icon: "Car", color: "indigo", kind: "expense", hint: "car payment, parking, tolls, rideshare, transit, car wash" },
  { key: "fuel", name: "Gas & Fuel", icon: "Fuel", color: "teal", kind: "expense", hint: "gas stations, fuel, EV charging" },
  { key: "insurance", name: "Insurance", icon: "Shield", color: "gray", kind: "expense", hint: "auto, home, renters, life, health premiums" },
  { key: "health", name: "Health", icon: "HeartPulse", color: "red", kind: "expense", hint: "doctor, dentist, pharmacy, prescriptions, vision" },
  { key: "kids", name: "Kids & Childcare", icon: "Baby", color: "mint", kind: "expense", hint: "daycare, babysitting, school supplies, kids activities, toys" },
  { key: "education", name: "Education", icon: "GraduationCap", color: "indigo", kind: "expense", hint: "tuition, classes, books, lessons" },
  { key: "household", name: "Household Supplies", icon: "SprayCan", color: "teal", kind: "expense", hint: "cleaning, paper goods, toiletries bought for the home" },
  { key: "home", name: "Home & Repairs", icon: "Hammer", color: "brown", kind: "expense", hint: "hardware store, repairs, furniture, appliances, lawn and garden" },
  { key: "shopping", name: "Shopping", icon: "ShoppingBag", color: "purple", kind: "expense", hint: "general merchandise, electronics, online shopping" },
  { key: "clothing", name: "Clothing", icon: "Shirt", color: "pink", kind: "expense", hint: "clothes, shoes, accessories" },
  { key: "personal", name: "Personal Care", icon: "Sparkles", color: "pink", kind: "expense", hint: "haircuts, salon, gym, cosmetics" },
  { key: "entertainment", name: "Entertainment", icon: "Ticket", color: "red", kind: "expense", hint: "movies, events, games, hobbies, outings" },
  { key: "subscriptions", name: "Subscriptions", icon: "Repeat", color: "purple", kind: "expense", hint: "streaming, apps, memberships, software" },
  { key: "pets", name: "Pets", icon: "PawPrint", color: "brown", kind: "expense", hint: "pet food, vet, grooming, pet supplies" },
  { key: "gifts", name: "Gifts & Giving", icon: "Gift", color: "red", kind: "expense", hint: "presents, donations, charity, church" },
  { key: "travel", name: "Travel", icon: "Plane", color: "cyan", kind: "expense", hint: "flights, hotels, vacation rentals" },
  { key: "debt", name: "Debt Payments", icon: "Landmark", color: "gray", kind: "expense", hint: "credit card payments, student loans, personal loans" },
  { key: "savings", name: "Savings", icon: "PiggyBank", color: "green", kind: "expense", hint: "transfers to savings, investments, retirement" },
  { key: "fees", name: "Taxes & Fees", icon: "Receipt", color: "gray", kind: "expense", hint: "taxes, bank fees, government fees, licenses" },
  { key: "other", name: "Other", icon: "Ellipsis", color: "gray", kind: "expense", hint: "anything that fits nowhere else" },
  { key: "paycheck", name: "Paycheck", icon: "Briefcase", color: "green", kind: "income", hint: "salary, wages, direct deposit" },
  { key: "side", name: "Side Income", icon: "Coins", color: "mint", kind: "income", hint: "freelance, selling items, side business" },
  { key: "refunds", name: "Refunds", icon: "RotateCcw", color: "teal", kind: "income", hint: "returns, reimbursements, cash back" },
  { key: "other_income", name: "Other Income", icon: "CircleDollarSign", color: "green", kind: "income", hint: "gifts received, interest, anything else" },
];

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: SystemColor;
  kind: CategoryKind;
  budget_cents: number;
  sort: number;
}
