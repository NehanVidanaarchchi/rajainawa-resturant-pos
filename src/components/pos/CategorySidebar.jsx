import {
  CakeSlice, Coffee, CookingPot, CupSoda, Drumstick, LayoutGrid, Sandwich, Soup, Utensils,
} from "lucide-react";

const categoryIcons = [
  [/fried rice/i, CookingPot],
  [/kottu|short eats/i, Sandwich],
  [/rice|curry|soup/i, Soup],
  [/tea|coffee/i, Coffee],
  [/beverage|drink|water/i, CupSoda],
  [/dessert|sweet/i, CakeSlice],
  [/devil/i, Drumstick],
];

export default function CategorySidebar({ categories, selected, onChange }) {
  return (
    <div className="pw-categories" role="group" aria-label="Food categories">
      {[{ id: "all", name: "All menu" }, ...categories].map(({ id, name }) => {
        const Icon = id === "all" ? Utensils : categoryIcons.find(([pattern]) => pattern.test(name))?.[1] ?? LayoutGrid;
        return (
          <button key={id} type="button" className="pw-category" aria-pressed={selected === id}
            onClick={() => onChange(id)}>
            <Icon size={21} aria-hidden="true" />
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
