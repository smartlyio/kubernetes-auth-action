import {exec} from '@actions/exec'
import * as fs from 'fs'
import * as path from 'path'
import {mocked} from 'jest-mock'
import {Context} from '../src/context'
import {configureKube, deconfigureKube} from '../src/kube'

jest.mock('@actions/exec', () => ({
  exec: jest.fn()
}))

const SAMPLE_PEM_CERT = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtestcertificatevalue',
  '-----END CERTIFICATE-----',
  ''
].join('\n')
const SAMPLE_CA_DATA = Buffer.from(SAMPLE_PEM_CERT, 'utf8').toString('base64')

const OLD_ENV = process.env
beforeEach(() => {
  process.env = {...OLD_ENV}
  mocked(exec).mockReset()
})

afterEach(() => {
  process.env = OLD_ENV
})

describe('test kubernetes configuration', () => {
  test('It configures kube with TLS verification enabled by default', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      isPost: false
    }

    await configureKube(context)

    const mockExec = mocked(exec)
    const calls = mockExec.mock.calls
    expect(calls.length).toBe(3)
    expect(calls[0]).toEqual([
      'kubectl config set-cluster',
      ['context', '--server=https://kube.example.com:6443']
    ])
    expect(
      (calls[0][1] ?? []).some(arg =>
        arg.includes('--insecure-skip-tls-verify')
      )
    ).toBe(false)
    expect(calls[1]).toEqual([
      'kubectl config set-context',
      [
        'context',
        '--user=deploy',
        '--cluster=context',
        '--namespace=application'
      ]
    ])
    expect(calls[2][0]).toEqual(
      '/bin/bash -c "kubectl config set-credentials deploy --token=$KUBERNETES_AUTH_TOKEN"'
    )
  })

  test('It configures kube with kubernetesCertificateAuthority file path', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthority: '/etc/ssl/certs/kube-ca.pem',
      isPost: false
    }

    await configureKube(context)

    const mockExec = mocked(exec)
    const calls = mockExec.mock.calls
    expect(calls.length).toBe(3)
    expect(calls[0]).toEqual([
      'kubectl config set-cluster',
      [
        'context',
        '--server=https://kube.example.com:6443',
        '--certificate-authority=/etc/ssl/certs/kube-ca.pem',
        '--embed-certs=true'
      ]
    ])
    expect(
      (calls[0][1] ?? []).some(arg =>
        arg.includes('--insecure-skip-tls-verify')
      )
    ).toBe(false)
  })

  test('It configures kube with base64 kubernetesCertificateAuthorityData and cleans up temp file', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const multilineCaData = `${SAMPLE_CA_DATA.slice(0, 40)}\n${SAMPLE_CA_DATA.slice(40)}  `
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'kube-prod.smartly.io',
      kubernetesClusterDomain: 'kube-prod.smartly.io',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: multilineCaData,
      isPost: false
    }

    let observedTempCaPath: string | undefined
    let observedTempCaContents: string | undefined

    mocked(exec).mockImplementation(async (commandLine, args) => {
      if (commandLine === 'kubectl config set-cluster' && args) {
        const caArg = args.find(arg =>
          arg.startsWith('--certificate-authority=')
        )
        expect(caArg).toBeDefined()
        observedTempCaPath = caArg?.replace('--certificate-authority=', '')
        if (observedTempCaPath) {
          observedTempCaContents = fs.readFileSync(observedTempCaPath, 'utf8')
        }
      }
      return 0
    })

    await configureKube(context)

    expect(observedTempCaPath).toBeDefined()
    expect(observedTempCaContents).toEqual(SAMPLE_PEM_CERT)
    expect(fs.existsSync(observedTempCaPath!)).toBe(false)
    expect(fs.existsSync(path.dirname(observedTempCaPath!))).toBe(false)

    const calls = mocked(exec).mock.calls
    expect(calls.length).toBe(3)
    expect(calls[0]).toEqual([
      'kubectl config set-cluster',
      [
        'kube-prod.smartly.io',
        '--server=https://kube.example.com:6443',
        `--certificate-authority=${observedTempCaPath}`,
        '--embed-certs=true'
      ]
    ])
    expect(
      (calls[0][1] ?? []).some(arg =>
        arg.includes('--insecure-skip-tls-verify')
      )
    ).toBe(false)
  })

  test('It cleans up temp CA file when kubectl config set-cluster fails', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: SAMPLE_CA_DATA,
      isPost: false
    }

    let observedTempCaPath: string | undefined
    mocked(exec).mockImplementation(async (commandLine, args) => {
      if (commandLine === 'kubectl config set-cluster' && args) {
        const caArg = args.find(arg =>
          arg.startsWith('--certificate-authority=')
        )
        observedTempCaPath = caArg?.replace('--certificate-authority=', '')
        throw new Error('kubectl failed')
      }
      return 0
    })

    await expect(configureKube(context)).rejects.toThrow('kubectl failed')
    expect(observedTempCaPath).toBeDefined()
    expect(fs.existsSync(observedTempCaPath!)).toBe(false)
    expect(fs.existsSync(path.dirname(observedTempCaPath!))).toBe(false)
  })

  test('It throws an error if both CA inputs are specified', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: SAMPLE_CA_DATA,
      kubernetesCertificateAuthority: '/etc/ssl/certs/kube-ca.pem',
      isPost: false
    }

    await expect(configureKube(context)).rejects.toThrow(
      /Cannot specify both kubernetesCertificateAuthority and kubernetesCertificateAuthorityData/
    )
    expect(mocked(exec).mock.calls.length).toBe(0)
  })

  test('It throws an error if kubernetesCertificateAuthorityData is raw PEM instead of base64', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: SAMPLE_PEM_CERT,
      isPost: false
    }

    await expect(configureKube(context)).rejects.toThrow(
      /expected base64-encoded PEM certificate data/
    )
    expect(mocked(exec).mock.calls.length).toBe(0)
  })

  test('It throws an error if kubernetesCertificateAuthorityData is malformed base64', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: 'not!valid!base64',
      isPost: false
    }

    await expect(configureKube(context)).rejects.toThrow(
      /expected base64-encoded PEM certificate data/
    )
    expect(mocked(exec).mock.calls.length).toBe(0)
  })

  test('It throws an error if decoded kubernetesCertificateAuthorityData is not a PEM certificate', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = 'token'
    const doubleEncodedCa = Buffer.from(SAMPLE_CA_DATA, 'utf8').toString(
      'base64'
    )
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      kubernetesCertificateAuthorityData: doubleEncodedCa,
      isPost: false
    }

    await expect(configureKube(context)).rejects.toThrow(
      /decoded value is not a PEM-encoded certificate/
    )
    expect(mocked(exec).mock.calls.length).toBe(0)
  })

  test('It throws an error if no token is available', async () => {
    process.env['KUBERNETES_AUTH_TOKEN'] = ''
    const context: Context = {
      kubernetesServer: 'https://kube.example.com:6443',
      kubernetesContext: 'context',
      kubernetesClusterDomain: 'kube.example.com',
      kubernetesNamespace: 'application',
      isPost: false
    }

    await expect(configureKube(context)).rejects.toThrowError(
      /No KUBERNETES_AUTH_TOKEN value/
    )

    const mockExec = mocked(exec)
    expect(mockExec.mock.calls.length).toBe(0)
  })

  test('It deconfigures kube', async () => {
    await deconfigureKube()

    const mockExec = mocked(exec)
    const calls = mockExec.mock.calls
    expect(calls.length).toBe(4)
    expect(calls[0]).toEqual(['kubectl config unset', ['clusters']])
    expect(calls[1]).toEqual(['kubectl config unset', ['contexts']])
    expect(calls[2]).toEqual(['kubectl config unset', ['current-context']])
    expect(calls[3]).toEqual(['kubectl config unset', ['users']])
  })
})
