import * as core from '@actions/core'

export function isPost(): boolean {
  // Will be false if the environment variable doesn't exist; true if it does.
  return !!process.env['STATE_isPost']
}

export interface Context {
  kubernetesServer: string
  kubernetesContext: string
  kubernetesClusterDomain: string
  kubernetesNamespace: string
  kubernetesCertificateAuthorityData?: string
  kubernetesCertificateAuthority?: string
  isPost: boolean
}

export async function getContext(): Promise<Context> {
  const kubernetesServerRaw: string = core.getInput('kubernetesServer')
  const kubernetesContext: string = core.getInput('kubernetesContext')
  const kubernetesClusterDomain: string = core.getInput(
    'kubernetesClusterDomain'
  )
  const kubernetesNamespace: string = core.getInput('kubernetesNamespace')
  const kubernetesCertificateAuthorityData: string = core.getInput(
    'kubernetesCertificateAuthorityData'
  )
  const kubernetesCertificateAuthority: string = core.getInput(
    'kubernetesCertificateAuthority'
  )
  const post: boolean = isPost()

  let kubernetesServer = kubernetesServerRaw
  if (kubernetesServer === '') {
    kubernetesServer = `https://${kubernetesClusterDomain}:6443`
  }

  const context: Context = {
    kubernetesServer,
    kubernetesContext,
    kubernetesClusterDomain,
    kubernetesNamespace,
    kubernetesCertificateAuthorityData,
    kubernetesCertificateAuthority,
    isPost: post
  }

  core.saveState('isPost', post)
  core.saveState('kubernetesServer', context.kubernetesServer)
  core.saveState('kubernetesContext', context.kubernetesContext)
  core.saveState('kubernetesClusterDomain', context.kubernetesClusterDomain)
  core.saveState('kubernetesNamespace', context.kubernetesNamespace)
  core.saveState(
    'kubernetesCertificateAuthorityData',
    context.kubernetesCertificateAuthorityData
  )
  core.saveState(
    'kubernetesCertificateAuthority',
    context.kubernetesCertificateAuthority
  )

  return context
}

export async function loadState(): Promise<Context> {
  const post: boolean = isPost()
  const context: Context = {
    kubernetesServer: core.getState('kubernetesServer'),
    kubernetesContext: core.getState('kubernetesContext'),
    kubernetesClusterDomain: core.getState('kubernetesClusterDomain'),
    kubernetesNamespace: core.getState('kubernetesNamespace'),
    kubernetesCertificateAuthorityData: core.getState(
      'kubernetesCertificateAuthorityData'
    ),
    kubernetesCertificateAuthority: core.getState(
      'kubernetesCertificateAuthority'
    ),
    isPost: post
  }
  return context
}
