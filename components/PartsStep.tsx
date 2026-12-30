import styles from "../app/dealer/parts/parts.module.css";

export default function PartsStep({step,total=2,label}:{step:number;total?:number;label:string}) {
  const progress = Math.round(step * 100 / total);
  const text = `Step ${step} of ${total}`;
  return <div className={styles.flowStep}>
    <div><strong>{label}</strong><span>{text}</span></div>
    <div className={styles.partsProgress} role="progressbar" aria-label={label} aria-valuenow={progress} aria-valuetext={text}>
      <span key={step} style={{width:progress+"%"}}/>
    </div>
  </div>;
}
