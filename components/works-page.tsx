import { HarnessSection } from "./harness-section";
import { QuantumSection } from "./quantum-section";
import { RyagentSection } from "./ryagent-section";
import { RydiveSection } from "./rydive-section";
import { RyboxSection } from "./rybox-section";

const jumps = [
  { href: "#ryharness", label: "RyHarness" },
  { href: "#rydive", label: "RyDive" },
  { href: "#rybox", label: "RyBox" },
  { href: "#ryagent", label: "RyAgent" },
  { href: "#quantum", label: "Quantum AI" },
];

export function WorksPage() {
  return (
    <main className="works-index">
      <header className="works-intro">
        <p>Selected works · Five explorations</p>
        <h1>Ideas,<br /><em>made&nbsp;&nbsp;tangible.</em></h1>
        <span>From agents with personalities and full-duplex local inference to sandboxed execution, hosted workforces, and the quantum horizon.</span>
        <a className="works-entry" href="#ryharness">Enter selected works <span aria-hidden="true">↓</span></a>
        <nav className="works-jump" aria-label="作品快速跳转">
          {jumps.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
        </nav>
      </header>
      <HarnessSection />
      <RydiveSection />
      <RyboxSection />
      <RyagentSection />
      <QuantumSection />
    </main>
  );
}
