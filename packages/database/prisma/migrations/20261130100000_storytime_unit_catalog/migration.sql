-- Unit content is served by Storytime. Its weekly plans are not Reading articles.
WITH storytime_series AS (
  INSERT INTO learning.series (code, name, cefr_level, ra_level_start, ra_level_end)
  VALUES ('STORYTIME', 'Storytime Advantage', '', 0, 0)
  ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
  RETURNING series_id
)
INSERT INTO learning.books (book_id, series_id, level_number, book_code, title, article_count, class_hours)
SELECT '74ae87e0-12f8-4bd2-97a3-6ce1143f0201', series_id, 2, 'Storytime Level 2 Unit 1',
       'Storytime Advantage Level 2, Unit 1', 0, 20
FROM storytime_series
ON CONFLICT (book_code) DO UPDATE SET
  series_id = EXCLUDED.series_id, level_number = EXCLUDED.level_number,
  title = EXCLUDED.title, class_hours = EXCLUDED.class_hours;
