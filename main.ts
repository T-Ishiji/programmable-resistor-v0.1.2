// Programmable Resistor v0.1 - MCP4017T-103E/LT + 1.5 kOhm series resistor
//% color="#267D77" icon="\uf1de" block="プログラマブル抵抗器"
namespace programmableResistor {
    export enum ManualMode {
        //% block="ボタンA・B"
        Buttons = 0,
        //% block="左右の傾き"
        Roll = 1,
        //% block="前後の傾き"
        Pitch = 2,
        //% block="停止"
        Stop = 3
    }
    export enum ChangeCurve {
        //% block="一定の速さで"
        Linear = 0,
        //% block="だんだん速く"
        Accelerate = 1,
        //% block="だんだん遅く"
        Decelerate = 2,
        //% block="はじめと終わりはゆっくり"
        Smooth = 3
    }
    export enum Division {
        //% block="5"
        Five = 5,
        //% block="10"
        Ten = 10,
        //% block="20"
        Twenty = 20,
        //% block="50"
        Fifty = 50,
        //% block="100"
        Hundred = 100
    }
    export enum Waveform {
        //% block="正弦波状"
        Sine = 0,
        //% block="三角波状"
        Triangle = 1,
        //% block="矩形波状"
        Square = 2,
        //% block="のこぎり波状"
        Saw = 3
    }

    const ADDRESS = 0x2f
    const R_SERIES = 1500
    const R_LADDER = 10000
    const R_WIPER = 100
    const MIN_OHM = 2000
    const MAX_OHM = 10000
    const MAX_CODE = 127
    let generation = 0
    let targetOhm = R_SERIES + R_WIPER + R_LADDER * 63 / MAX_CODE
    let lastCode = -1
    let displayEnabled = false
    let displayedLevel = -1

    function clamp(x: number, lo: number, hi: number): number {
        if (x != x) return lo
        return Math.max(lo, Math.min(hi, x))
    }
    function limitedOhm(ohm: number): number {
        return clamp(ohm, MIN_OHM, MAX_OHM)
    }
    function startAction(): number {
        generation += 1
        // Always send the first requested setting of a new action.
        lastCode = -1
        return generation
    }
    function refreshDisplay(): void {
        if (displayEnabled) displayedLevel = showLevel(targetOhm, displayedLevel)
    }
    function writeOhm(ohm: number): void {
        targetOhm = limitedOhm(ohm)
        let code = Math.round((targetOhm - R_SERIES - R_WIPER) * MAX_CODE / R_LADDER)
        code = clamp(code, 0, MAX_CODE)
        if (code != lastCode) {
            pins.i2cWriteNumber(ADDRESS, code, NumberFormat.UInt8LE, false)
            lastCode = code
        }
        refreshDisplay()
    }
    // 1–25 pixels show the requested resistance relative to the teaching range.
    // Draw only when the level changes; avoid scrolling or pausing.
    function showLevel(ohm: number, previousLevel: number): number {
        let level = 1 + Math.round(24 * (limitedOhm(ohm) - MIN_OHM) / (MAX_OHM - MIN_OHM))
        if (level != previousLevel) {
            for (let i = 0; i < 25; i++) {
                let x = i % 5
                let y = 4 - Math.floor(i / 5)
                if (i < level) led.plot(x, y)
                else led.unplot(x, y)
            }
        }
        return level
    }
    function secondsToMs(seconds: number, min: number, max: number): number {
        return Math.round(clamp(seconds, min, max) * 1000)
    }
    // Deadline-based waiting limits accumulation of loop and I2C overhead.
    function waitUntil(deadline: number, token: number): boolean {
        while (generation == token) {
            let remaining = deadline - input.runningTime()
            if (remaining <= 0) return true
            basic.pause(Math.min(remaining, 20))
        }
        return false
    }
    function curveAt(x: number, curve: ChangeCurve): number {
        if (curve == ChangeCurve.Accelerate) return x * x
        if (curve == ChangeCurve.Decelerate) return 1 - (1 - x) * (1 - x)
        if (curve == ChangeCurve.Smooth) return x * x * (3 - 2 * x)
        return x
    }
    function waveAt(x: number, wave: Waveform): number {
        if (wave == Waveform.Triangle) return x <= 0.5 ? 2 * x : 2 * (1 - x)
        if (wave == Waveform.Square) return x < 0.5 ? 0 : 1
        if (wave == Waveform.Saw) return x
        return (1 - Math.cos(2 * Math.PI * x)) / 2
    }

    /** 外部端子B/W間の目標抵抗値を指定する。実測値ではない。 */
    //% blockId=pr_set_ohm block="抵抗値を $ohm Ω にする"
    //% ohm.min=2000 ohm.max=10000 ohm.defl=5000
    //% weight=100
    export function setResistance(ohm: number): void {
        startAction()
        displayEnabled = true
        writeOhm(ohm)
    }

    /** 本体操作をバックグラウンドで開始する。Aで減少、Bで増加、A+Bで停止。傾きは-90～+90度を割り当てる。5×5 LEDで目標抵抗の相対レベルを表示する。 */
    //% blockId=pr_manual block="抵抗値を $mode で操作する 刻み $step Ω"
    //% step.min=100 step.max=2000 step.defl=100
    //% weight=90
    export function manualControl(mode: ManualMode, step: number): void {
        let token = startAction()
        displayEnabled = true
        if (mode == ManualMode.Stop) {
            refreshDisplay()
            return
        }
        step = clamp(step, 100, 2000)
        writeOhm(targetOhm)
        displayedLevel = -1
        refreshDisplay()
        control.inBackground(function () {
            while (generation == token) {
                let a = input.buttonIsPressed(Button.A)
                let b = input.buttonIsPressed(Button.B)
                if (a && b) {
                    startAction()
                    return
                }
                if (mode == ManualMode.Buttons) {
                    if (a) writeOhm(targetOhm - step)
                    if (b) writeOhm(targetOhm + step)
                    basic.pause(150)
                } else {
                    let angle = mode == ManualMode.Pitch ? input.rotation(Rotation.Pitch) : input.rotation(Rotation.Roll)
                    let fraction = (clamp(angle, -90, 90) + 90) / 180
                    let value = MIN_OHM + Math.round(fraction * (MAX_OHM - MIN_OHM) / step) * step
                    if (fraction >= 1) value = MAX_OHM
                    writeOhm(value)
                    basic.pause(50)
                }
            }
        })
    }

    /** 開始値から終了値まで指定時間で変化させる。最大100分割で近似。終了まで待つ。 */
    //% blockId=pr_ramp block="$from Ω から $to Ω まで|$seconds 秒で $curve 変化させる"
    //% from.min=2000 from.max=10000 from.defl=2000
    //% to.min=2000 to.max=10000 to.defl=10000
    //% seconds.min=0.1 seconds.max=600 seconds.defl=5
    //% weight=80 inlineInputMode=external
    export function ramp(from: number, to: number, seconds: number, curve: ChangeCurve): void {
        let token = startAction()
        displayEnabled = true
        from = limitedOhm(from)
        to = limitedOhm(to)
        let duration = secondsToMs(seconds, 0.1, 600)
        let steps = Math.max(1, Math.min(100, Math.floor(duration / 20)))
        writeOhm(from)
        let start = input.runningTime()
        for (let i = 1; i <= steps; i++) {
            if (!waitUntil(start + Math.round(duration * i / steps), token)) return
            writeOhm(from + (to - from) * curveAt(i / steps, curve))
        }
    }

    /** N分割では開始点を含むN+1点を設定する。開始から終了までN×間隔秒。 */
    //% blockId=pr_steps block="$from Ω から $to Ω まで|$divisions 分割して $interval 秒間隔で変化させる"
    //% from.min=2000 from.max=10000 from.defl=2000
    //% to.min=2000 to.max=10000 to.defl=10000
    //% divisions.defl=Division.Ten
    //% interval.min=0.02 interval.max=60 interval.defl=1
    //% weight=70 inlineInputMode=external
    export function stepped(from: number, to: number, divisions: Division, interval: number): void {
        let token = startAction()
        displayEnabled = true
        from = limitedOhm(from)
        to = limitedOhm(to)
        let n = Math.round(clamp(divisions, 1, 100))
        let duration = secondsToMs(interval, 0.02, 60)
        writeOhm(from)
        let start = input.runningTime()
        for (let i = 1; i <= n; i++) {
            if (!waitUntil(start + i * duration, token)) return
            writeOhm(from + (to - from) * i / n)
        }
    }

    /** 指定周期・回数だけ波形を再現する。終了時は下限値に戻る。終了まで待つ。 */
    //% blockId=pr_periodic block="$low Ω ～ $high Ω の範囲で|$period 秒周期の $wave の変化を $cycles 回繰り返す"
    //% low.min=2000 low.max=10000 low.defl=2000
    //% high.min=2000 high.max=10000 high.defl=10000
    //% period.min=0.2 period.max=600 period.defl=5
    //% cycles.min=1 cycles.max=100 cycles.defl=3
    //% weight=60 inlineInputMode=external
    export function periodic(low: number, high: number, period: number, wave: Waveform, cycles: number): void {
        let token = startAction()
        displayEnabled = true
        let lo = limitedOhm(Math.min(low, high))
        let hi = limitedOhm(Math.max(low, high))
        let ms = secondsToMs(period, 0.2, 600)
        let count = Math.round(clamp(cycles, 1, 100))
        // Even sample count ensures square/triangle half-period is sampled.
        let steps = Math.max(2, Math.min(100, 2 * Math.floor(ms / 40)))
        writeOhm(lo)
        let start = input.runningTime()
        for (let c = 0; c < count; c++) {
            for (let i = 1; i <= steps; i++) {
                if (!waitUntil(start + c * ms + Math.round(ms * i / steps), token)) return
                let fraction = i == steps ? 0 : waveAt(i / steps, wave)
                writeOhm(lo + (hi - lo) * fraction)
            }
        }
    }
}
