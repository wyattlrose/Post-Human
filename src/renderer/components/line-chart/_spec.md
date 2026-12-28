# Line Chart

## User Experience Design

The line chart is a reusable component that plots one or more series of values over time. It gives the user a clear, consistent view of how a measurement changes across dates, with exact values available on hover. Dates are displayed the same way across every chart in the application, while y-axis scaling is contextual and configured by the consuming page.

## Layout Design

The chart consists of a y-axis on the left, the plot area, an x-axis along the bottom, and an optional vertical legend to the right of the plot. Axis labels and background grid lines give the plot its scale; a hover tooltip shows the values of the nearest data point.

### Components

#### Axes and plot frame

- Do not draw short tick marks or vertical grid lines. Keep horizontal grid lines and axis labels.
- Format x-axis tick labels as local dates in `DD-MM-YY` format for every chart.
- Whole-number y-axis intervals omit decimal places; non-integer intervals use the configured number of decimal places.
- Draw horizontal borders at the top and bottom of the plot, with no vertical borders; its background is supplied by the consuming page.
- The plot border must not change plot dimensions, scales, or pointer interaction.
- Optional horizontal guides are semi-transparent colored lines at configured y values. A guide replaces the horizontal grid line at the same value; guides between ticks are also drawn when in range, without adding axis labels.

#### Y-axis padding

- When enabled, add one generated tick interval of empty space below the lowest and above the highest displayed y-axis tick.
- Padding extends beyond the generated edge ticks, even when those ticks are at a configured y-range limit.

#### Data points

- Unhighlighted data points are 3px in diameter, only slightly wider than the 2px chart line.
- Highlighted points are solid white dots with a subtle light glow, matching white fill and stroke, and the same size as unhighlighted points.
- A series containing one point always shows its point marker, even when `showPoints` is disabled;
  otherwise a single-point line would be invisible. Apply this independently to each series.
- `showPointsBelow` optionally shows all point markers when the total number of supplied points
  across series is strictly below the configured threshold, even if `showPoints` is false.
  `showPoints: true` continues to show all points regardless of the threshold.
- A non-interactive series is excluded from point hover and the marker threshold. A per-series
  `showPoints: false` suppresses its markers, including isolated points.

#### Color palette

- The default series accent is shared by series lines, points, and legend swatches.
- Grid, axis, hover, and tooltip colors follow the application's chart palette so that the chart looks consistent with the rest of the application.

#### Tooltip

- Show the hover tooltip by default; it can be disabled per chart.
- Show the x value as a local date and each y value to one decimal place with a `kg` suffix. Include a series label when present.
- Use a solid dark background, a subtle translucent white outline, a dark shadow, rounded corners, and centered text in distinct rows for the date and weight values. Keep a 6px gap between the rows.
- Style the date and value rows with the chart tooltip date and value palette colors.
- Center the tooltip horizontally above the selected point unless that would place its top above the chart; in that case, shift it down until its top aligns with the chart's top edge.

#### Empty state

- When no series contains data points, display the default axes and no legend labels.
- Preserve the plot frame for empty data.

#### Interaction

##### Data point hover

- While the pointer is inside the plot, determine the nearest data point using the pointer's x-coordinate only.
- Highlight the selected point and display its date and y value in the chart tooltip when tooltips are enabled. Disabling the tooltip hides only the tooltip, not the hover guide or highlighted points.
- Draw the slightly emphasized dotted vertical hover guide from the bottom of the plot to the highlighted point's y-coordinate. If multiple series have highlighted points at the same x-coordinate, extend the guide to the highest of those points.
- Hide the point highlight and tooltip when the pointer leaves the plot.

##### Annotation hover

- Annotations rendered in the plot overlay may have their own independent hover behavior, such as highlighting an annotation line.
- Annotation hover and data-point hover need not be simultaneous; an annotation may suppress point hover when its interaction requires exclusive highlighting.
- Annotation labels may receive pointer events when explicitly interactive; otherwise, they should not unintentionally change the annotation's hit area.

## Technical Design

- `LineChartOptions.series` supplies the initial data as an array of point arrays, with each inner array representing one series; x values are Unix epoch seconds. All x-axis tick and date-formatting logic lives within the chart.
- Y-axis scaling is contextual and is configured through `LineChartOptions`: `yMinimumRange`, `yMaximumRange`, `yDecimalPlaces`, and `yMinimumUnitInterval`.
- `horizontalGuides` accepts y values and CSS colors; out-of-range guides are not drawn.
- A series may specify `maxGap` in x-axis units; consecutive points farther apart begin a new
  line segment. Isolated points remain visible even when ordinary point markers are disabled.
- Empty-axis defaults and explicit x-domain precedence are described in the shared chart spec.

### Components

#### X-Axis

##### Ticks
- Clamp visible date domains to 7–29120 days.
- At or below 14 days of data, display ticks and labels for each day
- Greater 14 days of data, generate ticks using a unit thats a multiple of 7. Aim for a unit that leads to no more than 14 intervals/ticks displayed on the X-Axis. The maximum date range can exceed that target because the interval is capped at 364 days.
- The minimum and maximum interval are 7 and 364 days respectively. 

##### Labels
- At less than 6 months of data, the date label should only include month and day.
- At greater than 6 months of data, the date label should include the year.

#### Y-axis ticks

- Generate y ticks from the data in all series, using the smallest multiple of `yMinimumUnitInterval` that covers the data in no more than 8 visible intervals including optional padding.
- When `yTickInterval` is set to a positive finite value, use that fixed interval instead; the eight-interval target does not apply.
- `yMinimumRange` and `yMaximumRange` constrain the generated y ticks.
- `yDecimalPlaces` controls non-integer y-axis tick labels only; it does not affect tooltip values.

#### Y-axis padding

- `yAxisPadding` is an optional per-chart boolean setting and defaults to `false`.

#### Color palette

- Chart colors are defined in the root `--chart-*` palette in `global.css`; use its named accent, neutral, grid, axis, highlight, and tooltip roles rather than declaring chart colors in component styles.
- The default series accent is `--chart-accent-color`. A series-specific `--lc-series-color` override remains supported.
- Grid, axis, hover, and tooltip colors are derived from the root chart palette so changing a root palette token updates the chart consistently.

#### Tooltip

- `showTooltip` defaults to `true`; `showTooltip: false` hides only the tooltip.
- `tooltipUnit` overrides the value unit; it defaults to `kg`.

#### Rendering

- Call `onRender` after every render, including for empty data.

#### Annotation hover

- To suppress point hover, an annotation may clear the current point highlight with `hideHover()` and stop relevant pointer events from bubbling to the plot.
