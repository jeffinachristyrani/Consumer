/**
 * Supermarket Aisle Layout (all 20 Excel categories represented).
 * Aisles intentionally mix required and distractor categories with cosy,
 * real-world shop signage so students explore like a real grocery trip
 * instead of having answers handed to them.
 */

export const SUPERMARKET_AISLES = [
  {
    id: 'aisle-pantry',
    sign: 'Aisle 1',
    name: 'Grains & Pantry',
    accent: 'sage',
    subtitle: 'Sacks, flours, lentils & everyday cooking jars',
    categoryKeys: ['rice', 'sugar', 'wheat-flour', 'iodised-salt', 'toor-dal'],
  },
  {
    id: 'aisle-kitchen',
    sign: 'Aisle 2',
    name: 'Kitchen & Brew Corner',
    accent: 'butter',
    subtitle: 'Oils, warm drinks, spreads & quick noodles',
    categoryKeys: ['cooking-oil', 'biscuits', 'tea-powder', 'noodles', 'jam'],
  },
  {
    id: 'aisle-morning',
    sign: 'Aisle 3',
    name: 'Morning & Cool Shelf',
    accent: 'peach',
    subtitle: 'Bakery loaves, dairy chillers, juices & farm trays',
    categoryKeys: ['milk-uht', 'bread', 'curd', 'fruit-juice', 'eggs'],
  },
  {
    id: 'aisle-care',
    sign: 'Aisle 4',
    name: 'Care, Home & Study',
    accent: 'sky',
    subtitle: 'Bath, laundry & desk essentials',
    categoryKeys: ['bath-soap', 'toothpaste', 'detergent-powder', 'shampoo', 'notebooks'],
  },
];
