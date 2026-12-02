import useRestaurantCollection from "./useRestaurantCollection";

export default function useTables(restaurantId, { includeDisabled = false } = {}) {
  const { data, ...state } = useRestaurantCollection(restaurantId, "tables");
  const tables = data.filter((table) => includeDisabled || table.active === true)
    .sort((a, b) => a.tableNumber - b.tableNumber);
  return { ...state, tables };
}
