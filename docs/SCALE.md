# 20,000-row P0 measurement

Both stores finished 40 sequential commits of 500 synthetic rows. The filtered list met both targets, below 500 ms p95 and 300,000 serialized bytes. The database column uses [the standard local stack on GitHub's Ubuntu runner](https://github.com/riya782007/JMD-travels/actions/runs/48952413273/job/150562519208) at ba96a9f. The memory column is from the local pnpm test run on the same application code. See PROGRESS.md for the image versions.

| Operation | Memory | Supabase CLI |
| --- | ---: | ---: |
| Parse and validate all 20,000 rows | 1,019.6 ms | 618.6 ms |
| Commit all chunks | 3,942.7 ms | 26,544.3 ms |
| Slowest single chunk | 283.4 ms | 4,687.0 ms |
| Filtered page p95 | 87.9 ms | 222.1 ms |
| One profile | 4.4 ms | 21.7 ms |
| Duplicate page | 2.6 ms | 160.7 ms |
| Internal export | 86.9 ms | 5,481.3 ms |

| Serialized payload | Memory bytes | Supabase CLI bytes |
| --- | ---: | ---: |
| Original CSV, parsed locally | 1,088,911 | 1,088,911 |
| Largest validated chunk | 546,175 | 546,175 |
| Largest 50-row page | 43,422 | 24,672 |
| One profile | 1,887 | 1,932 |
| Ten review items and compared contacts | 18,699 | 31,115 |
| Deduplicated CSV | 1,020,004 | 1,019,992 |

## Method and limits

Use a fresh isolated stack following the README. Run `pnpm test` for memory and `SUPABASE_TEST=1 pnpm test:db` for Postgres. The tests/scale.ts harness emits a SCALE line with raw timings. It generates unique fake names, two cities and two cycles over the requested 10,000-number range. The DB runner also contains the small synthetic regression cases. Use one run per fresh project to avoid accumulating unrelated duplicate groups.

The harness times repository operations with performance.now. It requests pages 1–20 in name and ID order, filtering by synthetic name prefix, active lifecycle and city. P95 is the 19th sorted observation. The other times are single measurements. Size is the UTF-8 byte length of serialized application data. The profile includes its source row. The directory excludes raw import rows and audit history. For exports the server reads 1,000 matching contacts at a time, then assembles the CSV. These are logical payloads before HTTP headers, compression or HTML rendering.

The app previews up to 50 rows and sends sequential chunks. The benchmark separately measures full parsing and validated chunk commits. It does not measure browser rendering or a hosted platform's network and duration limits. Benchmark a representative synthetic workbook and concurrent writers before approving a pilot.

## Filter and sort plan

This is the matching and pagination step used by contact_page. The RPC additionally counts matches and hydrates selected rows. The function boundary hides internal joins in this plan.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM hygiene.matches('{"city":"Demo East","lifecycle":"active"}')
ORDER BY display_name, id LIMIT 50;
```

```text
 Limit  (cost=43.47..43.59 rows=50 width=54) (actual time=99.910..99.914 rows=50 loops=1)
   Buffers: shared hit=22380
   ->  Sort  (cost=43.47..45.97 rows=1000 width=54) (actual time=99.908..99.909 rows=50 loops=1)
         Sort Key: display_name, id
         Sort Method: top-N heapsort  Memory: 31kB
         Buffers: shared hit=22380
         ->  Function Scan on matches  (cost=0.25..10.25 rows=1000 width=54) (actual time=98.702..98.999 rows=10000 loops=1)
               Buffers: shared hit=22374
 Planning:
   Buffers: shared hit=23
 Planning Time: 0.211 ms
 Execution Time: 100.182 ms
```
