// React Bits · David Haz · public/react-bits-license.txt
// 只在当前卡片跟踪光标，光晕颜色由分类的主题变量定义。
import type { MouseEventHandler, PropsWithChildren } from 'react';

const handleMouseMove: MouseEventHandler<HTMLElement> = (event) => {
  const node = event.currentTarget;
  const rect = node.getBoundingClientRect();
  node.style.setProperty('--mouse-x', `${event.clientX - rect.left}px`);
  node.style.setProperty('--mouse-y', `${event.clientY - rect.top}px`);
};
export function SpotlightCard({ children, className }: PropsWithChildren<{ className: string }>) {
  return (
    <article onMouseMove={handleMouseMove} className={`card-spotlight ${className}`}>
      {children}
    </article>
  );
}
