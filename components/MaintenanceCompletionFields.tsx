import {completionFields} from '../lib/maintenance-display';
import styles from '../app/maintenance/page.module.css';

export default function MaintenanceCompletionFields({notes,completedBy}:{notes:string;completedBy?:string}){
  const fields=completionFields(notes);
  if(completedBy&&!fields.some(row=>row.label==='Technician'&&row.value===completedBy))
    fields.push({label:'Completed by',value:completedBy});
  return <dl className={styles.ledgerDetailGroup}>
    {fields.map(({label,value},index)=><div key={index}><dt>{label}</dt><dd style={{overflowWrap:'anywhere'}}>{value}</dd></div>)}
  </dl>;
}
