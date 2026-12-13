export const catalogSchema = `
CREATE TABLE catalog_meta (id INTEGER PRIMARY KEY CHECK(id=1),revision TEXT NOT NULL);
CREATE TABLE sources (name TEXT PRIMARY KEY, metadata TEXT NOT NULL);
CREATE TABLE parts (part_id TEXT PRIMARY KEY, part_name TEXT NOT NULL,
  category_id INTEGER NOT NULL, category_name TEXT NOT NULL, geometry TEXT NOT NULL,
  compatibility TEXT NOT NULL, area INTEGER NOT NULL, height REAL NOT NULL);
CREATE TABLE colors (color_id INTEGER PRIMARY KEY,color_name TEXT,rgb TEXT,
  ldraw_color_id INTEGER);
CREATE TABLE pairs (part_id TEXT NOT NULL,color_id INTEGER NOT NULL,
  element_evidence INTEGER NOT NULL DEFAULT 0,
  inventory_evidence INTEGER NOT NULL DEFAULT 0,
  first_year INTEGER,last_year INTEGER, PRIMARY KEY(part_id,color_id));
CREATE TABLE element_ids (part_id TEXT,color_id INTEGER,element_id TEXT,
  PRIMARY KEY(part_id,color_id,element_id));
CREATE TABLE relationships (rel_type TEXT,child_part_id TEXT,parent_part_id TEXT,
  PRIMARY KEY(rel_type,child_part_id,parent_part_id));
CREATE TABLE set_years (set_num TEXT PRIMARY KEY,year INTEGER);
CREATE TABLE inventory_years (inventory_id INTEGER PRIMARY KEY,year INTEGER);
CREATE INDEX parts_compatibility ON parts(compatibility,area,height,part_id);
CREATE INDEX parts_category ON parts(category_id);
`;

export const tileView = `
CREATE VIEW tile_elements AS SELECT p.part_id,c.color_id,p.part_name,c.color_name,
  (SELECT MIN(element_id) FROM element_ids e WHERE e.part_id=p.part_id
     AND e.color_id=c.color_id) AS element_id,c.rgb,c.ldraw_color_id
  FROM pairs a JOIN parts p USING(part_id) JOIN colors c USING(color_id)
  WHERE lower(p.category_name) LIKE '%tile%';
`;

export const themeSchema = `
DROP TABLE IF EXISTS theme_inventory_parts;
DROP TABLE IF EXISTS theme_inventories;
DROP TABLE IF EXISTS theme_sets;
DROP TABLE IF EXISTS themes;
CREATE TABLE themes(theme_id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER);
CREATE TABLE theme_sets(set_num TEXT PRIMARY KEY, theme_id INTEGER NOT NULL);
CREATE TABLE theme_inventories(inventory_id INTEGER PRIMARY KEY, set_num TEXT NOT NULL,
    version INTEGER NOT NULL);
CREATE TABLE theme_inventory_parts(inventory_id INTEGER NOT NULL, part_id TEXT NOT NULL,
    color_id INTEGER NOT NULL, PRIMARY KEY(inventory_id,part_id,color_id));
CREATE INDEX theme_sets_theme ON theme_sets(theme_id,set_num);
CREATE INDEX theme_inventories_set ON theme_inventories(set_num,inventory_id);
CREATE INDEX theme_pair_inventory ON theme_inventory_parts(part_id,color_id,inventory_id);
`;
