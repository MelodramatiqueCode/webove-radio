type VisualizerProps = {
  active: boolean;
};

export function Visualizer({ active }: VisualizerProps) {
  return (
    <div className={`visualizer ${active ? "visualizer--active" : ""}`} aria-hidden>
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} className="visualizer__bar" style={{ animationDelay: `${i * 0.12}s` }} />
      ))}
    </div>
  );
}
