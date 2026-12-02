-- St. Luke's Episcopal Hospital has Houston (Texas Medical Center) coordinates, but its location text and city
-- say "Granbury, TX" (a bad join on CCN 670053, which belongs to the Sugar Land rows). It showed up as "< 1 mi"
-- under Houston Methodist's "Nearby places" with a Granbury label. Distances are computed from the coordinates,
-- which are right; only the text is wrong. Guarded so it is a no-op if the row was already corrected.
UPDATE public.opportunities
   SET location = 'Houston, TX',
       city = 'Houston'
 WHERE id = '32b5a3c0-4d01-4bcb-ae12-88537fcccc19'
   AND location = 'Granbury, TX';
