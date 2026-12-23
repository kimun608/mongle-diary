import React from 'react'
import {FirebaseAccount} from './FirebaseAccount.jsx'

const projectId='mongle-diary-518116'
const authDomain=projectId+'.firebaseapp.com'

export async function mountCloud(root,App){
  // Keep the redirect handler on the same site, including on mobile Safari.
  if(location.hostname===projectId+'.web.app'){
    location.replace('https://'+authDomain+'/')
    return
  }
  if(location.hostname!==authDomain)throw Error('Unexpected host')
  const response=await fetch('/__/firebase/init.json',{cache:'no-store',redirect:'error'})
  if(!response.ok)throw Error('Could not load Firebase')
  const config=await response.json()
  if(config.projectId!==projectId||!config.apiKey||!config.appId)throw Error('Unexpected Firebase app')
  root.render(<FirebaseAccount App={App} config={{...config,authDomain,chatEnabled:true}}/>)
}
