/** Drawn lighthouse: shown at once while the 3D scene loads, and beside the login / signup forms. */
export function LighthouseArt({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 400 420" overflow="visible" className={className} aria-hidden="true" preserveAspectRatio="xMidYMax slice">
            <defs>
                <linearGradient id="la-beam-r" x1="0" x2="1"><stop stopColor="#ffd27a" stopOpacity=".6" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></linearGradient>
                <linearGradient id="la-beam-l" x1="1" x2="0"><stop stopColor="#ffd27a" stopOpacity=".6" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></linearGradient>
            </defs>
            <path d="M200 112 400 60v124z" fill="url(#la-beam-r)" />
            <path d="M200 112 0 60v124z" fill="url(#la-beam-l)" />
            <path d="M-600 330h1600v120H-600z" fill="#143f69" />
            <path d="M-600 350h1600v100H-600z" fill="#10355a" />
            <path d="M132 352l18-26 34-10 40 4 30 12 16 20z" fill="#4b5b70" />
            <path d="M172 330l9-190h38l9 190z" fill="#f3f1ea" />
            <path d="M176.300 240h47.400l1.800 40h-51z M180.300 160h39.400l1.900 40h-43.200z" fill="#d4483f" />
            <path d="M170 132h60v9h-60z" fill="#1d2c40" />
            <path d="M184 96h32v36h-32z" fill="#ffe3a8" />
            <path d="M176 97l24-28 24 28z" fill="#d4483f" />
            <path d="M191 330v-24a9 9 0 0118 0v24z" fill="#1d2c40" />
            {[[62, 344, 1], [318, 340, 0.8], [350, 384, 1.15], [110, 390, 1.2]].map(([x, y, s]) => (
                <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
                    <path d="M-18 0h36L9 11H-9z" fill="#dfe7f0" />
                    <path d="M0-17 11 0h-22z" fill="#fff" />
                </g>
            ))}
        </svg>
    )
}
