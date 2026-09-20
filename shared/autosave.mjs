/** Apply only YOLO proposals authorized on this device. Network retries never reapply a proposal. */
export class AutoSave {
  constructor({ enabled, authorized, apply, acknowledge, onError }) {
    Object.assign(this,{enabled,authorized,apply,acknowledge,onError});
    this.seen=new Set();this.active=new Set();this.running=false;
  }
  async process(session) {
    if(this.running)return;this.running=true;
    try {
      for(const proposal of session.proposals){
        if(!this.enabled())break;
        if(proposal.status!=='pending'||proposal.permissionMode!=='yolo'||!this.authorized(proposal.requestId)||this.seen.has(proposal.id))continue;
        this.seen.add(proposal.id);
        this.active.add(proposal.id);
        try {
          await this.apply(session.id,proposal);
          proposal.status='applied';
          await this.acknowledge(session.id,proposal.id,'applied');
        } catch(error){this.onError(proposal,error);}finally{this.active.delete(proposal.id);}
      }
    } finally {this.running=false;}
  }
}
