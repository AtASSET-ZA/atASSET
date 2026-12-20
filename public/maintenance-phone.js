// Recheck the signed-in user and current assignment before displaying any asset information.
self.addEventListener('push',event=>event.waitUntil((async()=>{
  const payload=event.data?.json();
  if(!payload?.deviceId || !payload.eventId)return;
  const params=new URLSearchParams({device:payload.deviceId,event:payload.eventId});
  const response=await fetch('/api/maintenance-phone?'+params,{credentials:'include',cache:'no-store'});
  if(!response.ok)return;
  const {event:alert}=await response.json();
  if(!alert)return;
  await self.registration.showNotification(alert.title,{body:alert.body,tag:alert.id,icon:'/brand/atasset-icon-inverse.png',data:alert.href});
})()));
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL(event.notification.data,self.location.origin);
  if(url.origin===self.location.origin && ['/maintenance','/tracking'].includes(url.pathname))
    event.waitUntil(self.clients.openWindow(url.href));
});
