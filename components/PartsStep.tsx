import { RecordingProgress } from "../app/fuel/recording-fields";
import styles from "../app/dealer/parts/parts.module.css";

export default function PartsStep({step,total=2,label}:{step:number;total?:number;label:string}) {
  return <div className={styles.flowStep} role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={total} aria-valuenow={step} aria-valuetext={`Step ${step} of ${total}`}>
    <RecordingProgress index={step - 1} count={total}/>
  </div>;
}
