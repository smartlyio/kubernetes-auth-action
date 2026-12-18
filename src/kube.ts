import * as exec from '@actions/exec'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {Context} from './context'

function decodeCertificateAuthorityData(caData: string): Buffer {
  const normalized = caData.replace(/\s+/g, '')
  if (
    normalized.length === 0 ||
    normalized.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)
  ) {
    throw new Error(
      'Invalid kubernetesCertificateAuthorityData: expected base64-encoded PEM certificate data'
    )
  }

  const decoded = Buffer.from(normalized, 'base64')
  if (decoded.length === 0 || decoded.toString('base64') !== normalized) {
    throw new Error(
      'Invalid kubernetesCertificateAuthorityData: expected base64-encoded PEM certificate data'
    )
  }

  const decodedText = decoded.toString('utf8')
  if (
    !/-----BEGIN [A-Z0-9 ]*CERTIFICATE-----/.test(decodedText) ||
    !/-----END [A-Z0-9 ]*CERTIFICATE-----/.test(decodedText)
  ) {
    throw new Error(
      'Invalid kubernetesCertificateAuthorityData: decoded value is not a PEM-encoded certificate'
    )
  }

  return decoded
}

export async function configureKube(context: Context): Promise<void> {
  if (!process.env.KUBERNETES_AUTH_TOKEN) {
    throw new Error(
      'No KUBERNETES_AUTH_TOKEN value provided in the environment'
    )
  }

  const caData = context.kubernetesCertificateAuthorityData?.trim() ?? ''
  const caFile = context.kubernetesCertificateAuthority?.trim() ?? ''
  if (caData && caFile) {
    throw new Error(
      'Cannot specify both kubernetesCertificateAuthority and kubernetesCertificateAuthorityData'
    )
  }

  const setClusterArgs: string[] = [
    context.kubernetesContext,
    `--server=${context.kubernetesServer}`
  ]

  let tempDir: string | undefined
  try {
    if (caData) {
      const decodedCa = decodeCertificateAuthorityData(caData)
      tempDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'kubernetes-auth-action-')
      )
      const tempCaPath = path.join(tempDir, 'ca.crt')
      fs.writeFileSync(tempCaPath, decodedCa, {mode: 0o600})
      setClusterArgs.push(
        `--certificate-authority=${tempCaPath}`,
        '--embed-certs=true'
      )
    } else if (caFile) {
      setClusterArgs.push(
        `--certificate-authority=${caFile}`,
        '--embed-certs=true'
      )
    }

    await exec.exec('kubectl config set-cluster', setClusterArgs)
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, {recursive: true, force: true})
    }
  }

  await exec.exec(`kubectl config set-context`, [
    context.kubernetesContext,
    `--user=deploy`,
    `--cluster=${context.kubernetesContext}`,
    `--namespace=${context.kubernetesNamespace}`
  ])
  await exec.exec(
    '/bin/bash -c "kubectl config set-credentials deploy --token=$KUBERNETES_AUTH_TOKEN"'
  )
}

export async function deconfigureKube(): Promise<void> {
  // Unset ALL configuration!
  const keys: string[] = ['clusters', 'contexts', 'current-context', 'users']
  const errors: string[] = []
  for (const key of keys) {
    try {
      await exec.exec(`kubectl config unset`, [key])
    } catch (e) {
      errors.push(`${e}`)
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join('\n'))
  }
}
