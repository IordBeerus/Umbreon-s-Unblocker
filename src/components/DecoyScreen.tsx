import type { CloakPreset } from '../types';

interface DecoyScreenProps {
  preset: CloakPreset;
  onRestore: () => void;
}

export function DecoyScreen({ preset, onRestore }: DecoyScreenProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900 px-6 py-10">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <p className="text-xs text-slate-500">{preset.decoySubject}</p>
            <h1 className="text-2xl font-bold tracking-tight mt-1">{preset.decoyTitle}</h1>
          </div>
          <button
            type="button"
            onClick={onRestore}
            className="px-3 py-1.5 text-xs font-medium text-slate-500 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Return
          </button>
        </div>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-semibold text-slate-900">1. Fundamental Theorem Review</h2>
            <p className="mt-2">
              If a function f(x) is continuous on the closed interval [a, b] and F(x) is an antiderivative of f(x) on [a, b], then the definite integral from a to b evaluates directly to F(b) - F(a).
            </p>
          </section>

          <section className="p-4 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs space-y-2">
            <div>d/dx [ sin(u) ] = cos(u) · du/dx</div>
            <div>d/dx [ ln(u) ] = (1 / u) · du/dx</div>
            <div>∫ e^(kx) dx = (1 / k) · e^(kx) + C</div>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">2. Practice Problems</h2>
            <ol className="mt-2 list-decimal list-inside space-y-2">
              <li>Evaluate the derivative of f(x) = (3x² + 4)⁵ with respect to x using the chain rule.</li>
              <li>Determine the critical points of g(x) = x³ - 6x² + 9x + 2 on the interval [0, 4].</li>
              <li>Approximate the area under y = √(x + 1) from x = 0 to x = 3 using four equal subintervals.</li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
