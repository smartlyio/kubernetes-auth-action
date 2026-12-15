# Kubernetes Auth Action

Authenticate kubectl with a service token, and deauthenticate after job completion.

## Requirements

Requires `kubectl` to be installed and available on the `PATH`.

## Environment variables

Expects the `KUBERNETES_AUTH_TOKEN` to contain the authentication token for the cluster.

## Inputs

| Name | Default | Required | Description |
| --- | --- | --- | --- |
| kubernetesClusterDomain | | yes | Fully qualified domain name of the cluster. |
| kubernetesServer | `https://<cluster-domain>:6443` | no | Kubernetes server. If this is not specified, the value used will be https://<kubernetesClusterDomain>:6443. Specify this paramater if a different server is required. |
| kubernetesContext | | yes | Kubernetes context name. Usually the name of the cluster, but can be random. |
| kubernetesNamespace | | yes | Kubernetes namespace name. Should be similar to service name. |
| kubernetesCertificateAuthorityData | | no | Base64-encoded PEM certificate authority data for verifying the Kubernetes API server TLS certificate. Mutually exclusive with `kubernetesCertificateAuthority`. |
| kubernetesCertificateAuthority | | no | Path to a PEM-encoded certificate authority file for verifying the Kubernetes API server TLS certificate. Mutually exclusive with `kubernetesCertificateAuthorityData`. |

## TLS verification

TLS server certificate verification is enforced by default.

- If neither CA input is provided, `kubectl` verifies the Kubernetes API server certificate against the system CA trust store.
- For clusters using a private or custom CA, pass either `kubernetesCertificateAuthorityData` (base64-encoded PEM) or `kubernetesCertificateAuthority` (path to a PEM file). The certificate is embedded into kubeconfig with `--embed-certs=true`.
- **Upgrading from `@v1`:** `v1` passed `--insecure-skip-tls-verify=true` unconditionally. Workflows targeting clusters with private CAs must provide a CA certificate input before upgrading to `@v2`.

## Example usage


``` yaml
name: Build & Deploy

on:
  push:
    branches:
      - master
  pull_request:
    branches:
      - master
jobs:
  do-things:
    needs: build
    runs-on: self-hosted
    steps:
      - uses: actions/checkout@v2
      - name: Auth
        env:
          KUBERNETES_AUTH_TOKEN: ${{ secrets.KUBERNETES_AUTH_TOKEN }}
        uses: smartlyio/kubernetes-auth-action@v2
        with:
          kubernetesClusterDomain: my-kubernetes-server.example.com
          kubernetesContext: kube-prod
          kubernetesNamespace: my-service-name
          kubernetesCertificateAuthorityData: ${{ vars.KUBERNETES_CA_CERT_DATA }}
```

## Development

Install the dependencies  
```bash
$ npm install
```

Build the typescript and package it for distribution
```bash
$ npm run build && npm run package
```

Run the tests :heavy_check_mark:  
```bash
$ npm test

 PASS  ./index.test.js
  ✓ ...

...
```
