// Synthesized lab sounds (no files): pops, boom, fizz, burner roar, glass clinks, pouring.

class ChemAudio {
    private ctx: AudioContext | null = null
    private noise: AudioBuffer | null = null
    private master: GainNode | null = null
    private fizzGain: GainNode | null = null
    private burnerGain: GainNode | null = null
    muted = false

    ensure() {
        if (typeof window === "undefined") return null
        if (!this.ctx) {
            const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
            if (!AC) return null
            const ctx = new AC()
            this.ctx = ctx
            this.master = ctx.createGain()
            this.master.gain.value = 0.8
            this.master.connect(ctx.destination)
            const len = ctx.sampleRate * 2
            const buf = ctx.createBuffer(1, len, ctx.sampleRate)
            const d = buf.getChannelData(0)
            for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
            this.noise = buf
            // continuous fizz
            this.fizzGain = this.loop(ctx, (src) => {
                const hp = ctx.createBiquadFilter()
                hp.type = "highpass"
                hp.frequency.value = 2500
                src.connect(hp)
                return hp
            })
            // burner roar
            this.burnerGain = this.loop(ctx, (src) => {
                const lp = ctx.createBiquadFilter()
                lp.type = "lowpass"
                lp.frequency.value = 420
                src.connect(lp)
                return lp
            })
        }
        if (this.ctx.state === "suspended") this.ctx.resume()
        return this.ctx
    }

    private loop(ctx: AudioContext, chain: (src: AudioBufferSourceNode) => AudioNode) {
        const src = ctx.createBufferSource()
        src.buffer = this.noise
        src.loop = true
        const out = chain(src)
        const g = ctx.createGain()
        g.gain.value = 0
        out.connect(g)
        g.connect(this.master!)
        src.start()
        return g
    }

    private burst(dur: number, filter: BiquadFilterType, freq: number, vol: number, q = 1) {
        const ctx = this.ensure()
        if (!ctx || this.muted || !this.noise) return
        const t = ctx.currentTime
        const src = ctx.createBufferSource()
        src.buffer = this.noise
        const f = ctx.createBiquadFilter()
        f.type = filter
        f.frequency.value = freq
        f.Q.value = q
        const g = ctx.createGain()
        g.gain.setValueAtTime(vol, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + dur)
        src.connect(f)
        f.connect(g)
        g.connect(this.master!)
        src.start(t, Math.random())
        src.stop(t + dur + 0.05)
    }

    private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
        const ctx = this.ensure()
        if (!ctx || this.muted) return
        const t = ctx.currentTime + delay
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.setValueAtTime(f0, t)
        o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
        const g = ctx.createGain()
        g.gain.setValueAtTime(vol, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + dur)
        o.connect(g)
        g.connect(this.master!)
        o.start(t)
        o.stop(t + dur + 0.05)
    }

    pop(strength = 1) {
        this.burst(0.12 + 0.1 * strength, "bandpass", 1400 + Math.random() * 900, 0.5 * strength, 0.8)
        this.tone("sine", 180, 60, 0.16, 0.45 * strength)
    }

    squeakyPop() {
        this.tone("triangle", 1100, 260, 0.22, 0.4)
        this.burst(0.18, "bandpass", 1800, 0.7, 0.7)
        this.tone("sine", 160, 50, 0.2, 0.5)
    }

    boom() {
        this.burst(1.6, "lowpass", 380, 1.4)
        this.burst(0.35, "bandpass", 1500, 0.9)
        this.tone("sine", 90, 28, 1.2, 0.9)
    }

    whoosh() {
        this.burst(1.2, "bandpass", 900, 0.5, 0.5)
        this.tone("sawtooth", 70, 40, 1.1, 0.08)
    }

    clink() {
        this.tone("sine", 2600, 2500, 0.25, 0.12)
        this.tone("sine", 3900, 3800, 0.18, 0.06)
    }

    pour(seconds = 0.9) {
        const ctx = this.ensure()
        if (!ctx || this.muted || !this.noise) return
        const t = ctx.currentTime
        const src = ctx.createBufferSource()
        src.buffer = this.noise
        const f = ctx.createBiquadFilter()
        f.type = "bandpass"
        f.frequency.setValueAtTime(600, t)
        f.frequency.linearRampToValueAtTime(1100, t + seconds)
        f.Q.value = 2.5
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.001, t)
        g.gain.linearRampToValueAtTime(0.35, t + 0.08)
        g.gain.setValueAtTime(0.35, t + seconds - 0.15)
        g.gain.linearRampToValueAtTime(0.001, t + seconds)
        src.connect(f)
        f.connect(g)
        g.connect(this.master!)
        src.start(t)
        src.stop(t + seconds + 0.05)
    }

    ignite() {
        this.burst(0.5, "lowpass", 900, 0.6)
        this.tone("sine", 120, 70, 0.3, 0.2)
    }

    hiss() {
        this.burst(0.6, "highpass", 3000, 0.35)
    }

    setFizz(level: number) {
        if (!this.ctx || !this.fizzGain) return
        this.fizzGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.35, level * 0.35), this.ctx.currentTime, 0.15)
    }

    setBurner(on: boolean) {
        if (!this.ctx || !this.burnerGain) return
        this.burnerGain.gain.setTargetAtTime(this.muted || !on ? 0 : 0.22, this.ctx.currentTime, 0.2)
    }

    setMuted(m: boolean) {
        this.muted = m
        if (m) {
            this.setFizz(0)
            this.setBurner(false)
        }
    }

    stopAll() {
        this.setFizz(0)
        this.setBurner(false)
    }
}

export const chemAudio = new ChemAudio()
