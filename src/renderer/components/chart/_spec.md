# Shared Chart

## Technical Design

The chart base owns the frame, axes, date and numeric ticks, scales, series and legend setup, resize lifecycle, and shared bar geometry. Line, stacked-bar, range-bar, and dumbbell charts provide their own data rendering and interaction behavior.

Shared styles live in `chart.css`. Keep the existing `line-chart` and `lc-*` CSS hooks and the line-chart tick and scale exports compatible with existing consumers.

Display the legend to the right of the plot, with keys ordered vertically. Hidden legends reserve no space unless the consumer specifies a shared legend column width. An optional yAxisWidth specifies the minimum y-axis column width in pixels, including padding; wider labels may expand it.

Legend labels use 14px type, with 8px vertical spacing between keys and enlarged mark-shaped swatches.

The plot has subtle horizontal top and bottom borders, but no vertical borders or vertical grid lines. Ordinary horizontal grid lines and the plot borders use the same faint color and 2px thickness; do not draw ordinary grid lines over the frame at plot edges. Colored horizontal guides remain distinct. Clip the SVG to the plot, but keep the tooltip and interactive overlay outside that clipping. The plot background is transparent so a consuming card can supply the surface color. Use bright, bold tabular axis numerals and equally bright, bold legend labels, plus an elevated tooltip. Legend swatches reflect each chart's marks: lines for line charts, blocks for stacked bars, vertical bars for ranges, and paired circles joined vertically for dumbbells.

Padding extends both y-axis ends for line charts and only the upper end for stacked-bar charts. Preserve each chart's existing empty-state and render callback behavior.

Automatically generated y-axis ticks target no more than eight visible intervals, including optional padding. Explicit fixed tick intervals are not subject to that target.

Line and bar charts render axes and a frame even when all series are empty. Their exact empty y-axis
bounds are `yMinimumDefault` and `yMaximumDefault`, defaulting to 0 and 10; data-axis limits and
padding do not change these bounds. `xDefaultRange` defaults to 28 days in seconds and sets the
empty x domain from that many seconds before now through now. An explicitly selected x domain takes
precedence, including on empty charts, so shared time-range controls remain aligned. Invalid or
non-increasing empty y bounds fall back to 0–10; invalid or nonpositive x ranges fall back to 28 days.
Empty legends stay hidden by default; `showLegendWhenEmpty` opts labelled series into an empty
legend when `showLegend` is enabled. Empty charts still invoke their render callbacks.

An optional `timingLabel` enables console diagnostics for data sorting and legend setup, redraw
causes, axis and series drawing, and render callbacks. Report elapsed synchronous time and point
counts, not point values. These timings exclude subsequent browser layout and painting.

Line and stacked-bar visible domains are clamped to 7–29120 days. Their date ticks use the same
positions on the shared time scale. Stacked bars with explicit interval boundaries fill their
intervals with proportional spacing, including the final partial interval.
Segments in a stack share their horizontal bounds and meet without background-colored seams;
use crisp, unstroked rectangle edges so fractional coordinates do not introduce antialiased gaps.
