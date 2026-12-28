#### TDEE Calculation

*TDEE* = *Average Daily Intake* - (*$\Delta$ Stored Energy*/ *Days*)

* *$\Delta$ Stored Energy* will be computed using a linear regression slope across X days.
* *Average Daily Intake* will be the average daily intake across X days, but the X day range will start and end 1 day behind the weight calculations since the calorie intake influences the next-day weight, not current days weight.

The length of time to use for this calculation will be 28 days.

Use a rolling current-period estimate, independent of the chart selection. The weight window covers
today and the preceding 27 local calendar days, up to the current time. The intake window covers
the preceding 28 local calendar dates, ending yesterday. Use Cronometer's recorded energy (kcal),
averaging available non-null days without treating missing days as zero. Regress weight in kg on
elapsed days, and convert the slope using 7,700 kcal/kg. Require at least one recorded intake day
and two distinct weight timestamps; otherwise the estimate is unavailable. Expose intake-day and
weight-reading coverage so incomplete data is apparent.
