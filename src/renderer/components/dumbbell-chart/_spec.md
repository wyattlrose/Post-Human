# Dumbbell Chart

## User Experience Design

Display paired numeric values at each date as two circles joined by a vertical line. Each labelled series supplies its own color, and multiple dates or pairs remain independent.

## Technical Design

Reuse the shared chart frame, date axis, numeric scaling, legend, and lifecycle. Include both values when calculating the y range. Hovering selects the nearest date and shows both values and the series label in the chart tooltip. Preserve empty-state behavior and allow the consumer to configure the labels and unit.
