import { getDb } from './client';

// Pantries seeded near Cheltenham/Elkins Park, PA (40.0285, -75.1639)
const PANTRIES = [
  {
    name: 'Cheltenham Township Food Pantry',
    address: '8230 Old York Rd, Elkins Park, PA 19027',
    lat: 40.0712,
    lng: -75.1318,
    description: 'Township-run pantry open Tue & Thu 10am–1pm. No residency requirement.',
    lastUpdated: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Grains', items: ['White Rice (5lb)', 'Egg Noodles', 'Rolled Oats', 'Cornmeal', 'Bread Flour'] },
      { category: 'Canned Goods', items: ['Chickpeas', 'Diced Tomatoes', 'Cream of Mushroom Soup', 'Black Beans', 'Corn'] },
      { category: 'Produce', items: ['Apples', 'Bananas', 'Carrots', 'Russet Potatoes', 'Onions'] },
    ],
  },
  {
    name: 'Abington SHARE Food Program',
    address: '1267 Old York Rd, Abington, PA 19001',
    lat: 40.1147,
    lng: -75.1199,
    description: 'SHARE distribution site. Monthly pickup, pre-registration encouraged.',
    lastUpdated: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Dairy', items: ['Whole Milk (half gallon)', 'Shredded Mozzarella', 'Greek Yogurt (6oz)', 'Butter (1lb)'] },
      { category: 'Protein', items: ['Peanut Butter (16oz)', 'Canned Tuna (5oz)', 'Canned Chicken', 'Eggs (dozen)'] },
      { category: 'Snacks', items: ['Granola Bars (box of 6)', 'Saltine Crackers', 'Raisins', 'Animal Crackers'] },
    ],
  },
  {
    name: 'Elkins Park Free Fridge',
    address: '7894 Ashbourne Rd, Elkins Park, PA 19027',
    lat: 40.0763,
    lng: -75.1284,
    description: 'Community free fridge. Open 24/7 — take what you need, leave what you can.',
    lastUpdated: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Prepared Meals', items: ['Chicken and Rice', 'Lentil Soup', 'Mac & Cheese', 'Vegetable Stew'] },
      { category: 'Produce', items: ['Spinach', 'Bell Peppers', 'Zucchini', 'Cherry Tomatoes', 'Avocados'] },
      { category: 'Beverages', items: ['Orange Juice (1qt)', 'Apple Juice Box', 'Almond Milk', 'Sparkling Water'] },
    ],
  },
  {
    name: 'La Salle University Community Pantry',
    address: '1900 W Olney Ave, Philadelphia, PA 19141',
    lat: 40.0372,
    lng: -75.1661,
    description: 'Open to neighbors and students. Wednesdays 12pm–4pm during the school year.',
    lastUpdated: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Bread & Bakery', items: ['Whole Wheat Bread', 'Flour Tortillas (10-pack)', 'Bagels (6-pack)', 'English Muffins'] },
      { category: 'Grains', items: ['Brown Rice (2lb)', 'Penne Pasta', 'Quinoa', 'Oatmeal Packets'] },
      { category: 'Condiments', items: ['Olive Oil (250ml)', 'Soy Sauce', 'Hot Sauce', 'Ketchup', 'Salsa'] },
    ],
  },
  {
    name: 'Olney Neighbors Mutual Aid',
    address: '5541 N 5th St, Philadelphia, PA 19120',
    lat: 40.0353,
    lng: -75.1431,
    description: 'Volunteer-run weekly distribution every Saturday 9am–12pm. Spanish and Vietnamese spoken.',
    lastUpdated: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Baby & Kids', items: ['Formula Stage 1', 'Gerber Fruit Pouches', 'Diapers (Size 3)', 'Baby Wipes'] },
      { category: 'Frozen', items: ['Mixed Vegetables (1lb)', 'Chicken Thighs', 'Fish Fillets', 'Edamame'] },
      { category: 'Canned Goods', items: ['Kidney Beans', 'Beef Stew', 'Vegetable Broth', 'Tomato Paste', 'Peas'] },
    ],
  },
  {
    name: 'Glenside Food Cupboard',
    address: '16 E Glenside Ave, Glenside, PA 19038',
    lat: 40.1014,
    lng: -75.1523,
    description: 'Faith-based pantry open Mon, Wed, Fri 9am–11am. All are welcome.',
    lastUpdated: new Date(Date.now() - 1.5 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Dairy', items: ['2% Milk (1 gallon)', 'Cream Cheese (8oz)', 'Sour Cream', 'Cheddar Slices'] },
      { category: 'Protein', items: ['Canned Salmon', 'Peanut Butter', 'Dried Lentils (1lb)', 'Black Bean Cans'] },
      { category: 'Produce', items: ['Sweet Potatoes', 'Kale Bunch', 'Oranges', 'Garlic', 'Celery'] },
    ],
  },
  {
    name: 'Jenkintown Food Pantry',
    address: '411 Vernon Rd, Jenkintown, PA 19046',
    lat: 40.0942,
    lng: -75.1305,
    description: 'Small but well-stocked. Open Saturdays 10am–1pm. Accepts walk-ins.',
    lastUpdated: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
    inventory: [
      { category: 'Grains', items: ['Long Grain White Rice', 'Spaghetti', 'Cornbread Mix', 'Cream of Wheat'] },
      { category: 'Snacks', items: ['Peanut Butter Crackers', 'Fruit Cups', 'Popcorn', 'Rice Cakes', 'Graham Crackers'] },
      { category: 'Canned Goods', items: ['Chicken Noodle Soup', 'Pinto Beans', 'Crushed Tomatoes', 'Green Beans', 'Peaches in Syrup'] },
    ],
  },
];

export function seedDatabase(): void {
  const db = getDb();
  db.withTransactionSync(() => {
    for (const pantry of PANTRIES) {
      const result = db.runSync(
        `INSERT INTO pantries (name, address, lat, lng, description, lastUpdated)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [pantry.name, pantry.address, pantry.lat, pantry.lng, pantry.description, pantry.lastUpdated]
      );
      const pantryId = result.lastInsertRowId;
      const capturedAt = new Date().toISOString();
      for (const inv of pantry.inventory) {
        db.runSync(
          `INSERT INTO inventory (pantry_id, category, items, captured_at)
           VALUES (?, ?, ?, ?)`,
          [pantryId, inv.category, JSON.stringify(inv.items), capturedAt]
        );
      }
    }
  });
}
