import { useEffect, useRef, useState, type ReactNode } from 'react';

// Observe small blocks rather than every card. Measurements are in layout
// pixels so the website canvas can scale independently of the scroll position.
function Block({ initial, pinned, count, children }: {
  initial: boolean; pinned: boolean; count: number; children: () => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const height = useRef<number>();
  const [near, setNear] = useState(initial);
  const [focused, setFocused] = useState(false);
  const visible = near || pinned || focused;
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      setNear(entries[entries.length - 1].isIntersecting);
    }, {rootMargin: '1200px 0px'});
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = ref.current;
    if (!visible || !node) return;
    const measure = () => { if (node.offsetHeight) height.current = node.offsetHeight; };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);
  return <div ref={ref} data-register-block={visible ? 'visible' : 'spacer'}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    style={visible ? {display:'grid', gap:'inherit', minWidth:0} : {height:height.current ?? count * 200}}>
    {visible ? children() : null}
  </div>;
}

export default function RegisterWindow<T>({rows, render, rowKey, pinned}: {
  rows: T[]; render: (row: T) => ReactNode; rowKey: (row: T) => string; pinned: (row: T) => boolean;
}) {
  if (rows.length <= 60) return <>{rows.map(render)}</>;
  const blocks = [];
  for (let start = 0; start < rows.length; start += 8) {
    const chunk = rows.slice(start, start + 8);
    blocks.push(<Block key={rowKey(chunk[0])} initial={start === 0} pinned={chunk.some(pinned)} count={chunk.length}>
      {() => chunk.map(render)}
    </Block>);
  }
  return <>{blocks}</>;
}
