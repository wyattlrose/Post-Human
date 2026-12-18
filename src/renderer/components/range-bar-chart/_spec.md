# Range Bar Chart

## User Experience Design

Display individual numeric ranges as vertical bars at dates on a shared time axis. Multiple ranges can occur at the same date and should remain separate rather than being stacked or averaged.

## Technical Design

Reuse the shared chart frame, date axis, legend, and lifecycle. Accept labelled series of points with an epoch-second x value and two numeric y endpoints. Support a fixed y domain, fixed tick interval, custom y-label formatting, inverted y direction, and configurable maximum bar width. Render every valid range independently and clip bars to the plot.

When a fixed y domain is supplied, display that domain and the selected x-axis range even if all
series are empty. Consumers may opt into `showLegendWhenEmpty` to show the supplied labelled series
without points. Without a fixed domain, retain the existing empty-axis behavior.
