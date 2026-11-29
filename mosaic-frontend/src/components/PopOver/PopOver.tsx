import { useEffect, useRef } from 'react';
import {useSpring, animated } from 'react-spring';
import { PopOverProps } from '@interfaces/PopOverProps';
import './popOver.scss';


const PopOver: React.FC<PopOverProps> = ({
  children,
  width,
  height,
  showTop,
  hideTop,
  isActive}) => {
  const slideProps = useSpring({
    from: {
      top: isActive ? hideTop : showTop
    },
    to: {
      top: isActive ? showTop : hideTop
    }
  });

  // a closed sheet sits off screen, and its buttons shouldn't be reachable by
  // keyboard or screen reader there
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    containerRef.current?.toggleAttribute('inert', !isActive);
  }, [isActive]);

  return (
    <div
      className='popOver'
      ref={containerRef}
      style={{
        width,
        height
      }}
    >
      <animated.div
        className='popOver__animatedDiv'
        style={{...slideProps }}
      >
        {children}
      </animated.div>
    </div>
  );
}

export default PopOver;
