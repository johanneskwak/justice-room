'use client';
import { Component, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { canUsePaper } from '@/lib/paper';
import World, { type WorldProps } from './World';

const World3D = dynamic(() => import('./World3D'), { ssr: false, loading: () => <div className="paper-stage" /> });

/** 3D 장면을 만들다 실패하면 도트 화면으로 돌아간다. */
class Fallback extends Component<{ spare: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.spare : this.props.children; }
}

export default function WorldStage(props: WorldProps) {
  const flat = <World {...props} />;
  return canUsePaper(props.scenario) ? <Fallback spare={flat}><World3D {...props} /></Fallback> : flat;
}
