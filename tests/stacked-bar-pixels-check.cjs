const {app, BrowserWindow} = require('electron');
const path = require('node:path');
const scale = Number(process.env.TEST_SCALE_FACTOR || 1);
app.commandLine.appendSwitch('force-device-scale-factor', String(scale));

app.whenReady().then(async () => {
    const win = new BrowserWindow({
        show: true, width: 600, height: 450, useContentSize: true,
        webPreferences: {backgroundThrottling: false}
    });
    try {
        await win.loadFile(path.join(process.cwd(), 'src/renderer/index.html'));
        const rects = await win.webContents.executeJavaScript(`(async () => {
            const {BarChart} = await import('../../dist/src/renderer/components/bar-chart/bar-chart.js');
            const style = document.createElement('style');
            style.textContent = '.pixel-test {position:fixed;left:25.3px;top:25.4px;width:389px;z-index:9999;background:#141414} ' +
                '.pixel-test .first {--lc-series-color:#ff0000} .pixel-test .second {--lc-series-color:#00ff00} ' +
                '.pixel-test .third {--lc-series-color:#0000ff}';
            document.head.appendChild(style);
            const container = document.createElement('div');
            container.className = 'pixel-test';
            document.body.appendChild(container);
            const chart = new BarChart(container, {barWidth: 27});
            chart.element.style.setProperty('--lc-height', '207px');
            chart.setXDomain([1000000, 1691200]);
            chart.setData([
                {id:'first', className:'first', points:[{x:1345600,y:49.13}]},
                {id:'second', className:'second', points:[{x:1345600,y:69.37}]},
                {id:'third', className:'third', points:[{x:1345600,y:37.91}]}
            ]);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return [...container.querySelectorAll('.bc-bar')].map(rect => {
                const bounds = rect.getBoundingClientRect();
                return {left:bounds.left, right:bounds.right, top:bounds.top, bottom:bounds.bottom};
            });
        })()`);
        if (rects.length !== 3) throw new Error('Missing stacked bar segments');
        const image = await win.webContents.capturePage();
        const {width, height} = image.getSize();
        const pixels = image.toBitmap();
        const colorAt = (x, y) => {
            const offset = (y * width + x) * 4;
            return [pixels[offset + 2], pixels[offset + 1], pixels[offset]];
        };
        // Accommodate the display's color profile while rejecting background and blended edges.
        const colors = [
            ([r, g, b]) => r > 170 && g < 100 && b < 100,
            ([r, g, b]) => g > 200 && r < 160 && b < 110,
            ([r, g, b]) => b > 180 && r < 80 && g < 80
        ];
        const bounds = colors.map((isColor, index) => {
            let left = width, right = -1, top = height, bottom = -1;
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    if (!isColor(colorAt(x, y))) continue;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
            }
            if (right < 0) throw new Error(`Segment ${index} is not visible`);
            return [left, right, top, bottom];
        });
        if (bounds.some(bound => bound[0] !== bounds[0][0] || bound[1] !== bounds[0][1])) {
            throw new Error(`Stack segments have different pixel bounds: ${JSON.stringify(bounds)}`);
        }
        const x = Math.floor((bounds[0][0] + bounds[0][1]) / 2);
        const top = Math.min(...bounds.map(bound => bound[2]));
        const bottom = Math.max(...bounds.map(bound => bound[3]));
        for (let y = top; y <= bottom; y++) {
            // The desktop compositor can blend the two bright colors at fractional display
            // scales, but the dark chart background must never show through a transition.
            if (Math.max(...colorAt(x, y)) < 150) {
                throw new Error(`Background-colored seam at y=${y}: ${colorAt(x, y)}`);
            }
        }
        console.log(`Stacked bar pixel checks passed at scale ${scale}`);
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
});
