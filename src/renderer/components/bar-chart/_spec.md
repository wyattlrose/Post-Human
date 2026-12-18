# Stacked Bar Chart

## Technical Design

Clamp visible x domains to 7–29120 days. For ranges up to and including 84 days, display supplied
daily values without aggregation. Use the same date ticks and positions as line charts; do not move
labels to bar centers.

Bars with explicit interval boundaries span the visible portion of their interval, less a desired
5rem gap between adjacent bars. Cap the gap at 20% of each interval's displayed width so daily
bars remain legible in narrow charts. Use the same bounds for every segment in a stack. Gaps and
missing intervals must not cause a bar to expand into another interval; partial intervals use their
actual visible boundaries. For points without interval bounds, retain the configured maximum
`barWidth` behavior. See the shared chart spec for axes and stacked-segment rendering.
