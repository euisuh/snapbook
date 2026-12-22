export function clipBookmarklet(origin: string) {
  const target = JSON.stringify(new URL('/admin', origin).href)
  return `javascript:(()=>{const u=new URL(${target});const v=document.querySelector('video');u.searchParams.set('clip',location.href);u.searchParams.set('timeMs',Math.floor((v?.currentTime||0)*1000));window.open(u.href,'_blank','noopener');})()`
}
