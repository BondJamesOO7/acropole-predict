# Publicar o Acropole Predict com servidor (faucet e Zerion funcionando)

O site que o Arc Studio publica é só de arquivos. Para a **faucet automática** e a **Zerion** funcionarem, o projeto precisa ser publicado na Vercel **a partir do código-fonte**, porque essas duas funções rodam no servidor (pasta `api/`). O projeto já está preparado: tem `vercel.json`, `.gitignore` (que impede o envio do `.env`) e o script `build`.

## Passo 1. Colocar o projeto no GitHub
No Arc Studio, abra o menu **+** do chat (ou **Integrations**, no topo) e use a opção de enviar o projeto para o GitHub. Se não tiver conta, crie uma em github.com. O `.gitignore` garante que o arquivo `.env` (com as chaves) **não vai** junto.

## Passo 2. Importar na Vercel
1. Em vercel.com, clique em **Add New**, depois **Project**.
2. Escolha o repositório que você acabou de criar e clique em **Import**.
3. Não precisa mudar nada em "Build and Output Settings": o `vercel.json` já define tudo.
4. **Antes de clicar em Deploy**, abra "Environment Variables" e preencha como no passo 3.

## Passo 3. Variáveis de ambiente (Production)
Os valores estão no arquivo `.env` do projeto (aba Code). Copie cada um para a Vercel. Nunca cole as chaves em chats ou em posts.

| Nome | O que é | Marcar como Sensitive? |
|---|---|---|
| `VITE_MARKET_V2_ADDRESS` | Contrato novo: `0x3c95f618a925450a9fbe9f40e1be0c3a818a2ac0` | Não (é público) |
| `VITE_MARKET_ADDRESS` | Contrato antigo (v1): `0x39957a46115c33ebd09dd7d958c6912dec00884b` | Não (é público) |
| `FAUCET_PRIVATE_KEY` | Carteira da faucet, só com USDC de teste | **Sim** |
| `ZERION_API_KEY` | Chave da Zerion | **Sim** |
| `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` | Opcional. Banco de dados do botão Hide (crie um Redis grátis em upstash.com, ou use a integração Upstash Redis da Vercel, que já cria as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`). Sem isso nada pode ser ocultado | **Sim** |
| `ZERION_ENV` | Opcional. Deixe vazio (a Zerion cobre a mainnet da Arc) | Não |
| `FAUCET_AMOUNT_USDC` | Opcional. USDC de teste por pedido (padrão 5) | Não |
| `VITE_CLIENT_KEY` e `VITE_CLIENT_URL` | Passkey (Circle Modular Wallets). Opcionais | Não |

Atenção: tudo que começa com `VITE_` fica público no site. As duas chaves secretas (`FAUCET_PRIVATE_KEY` e `ZERION_API_KEY`) **não** começam com `VITE_`, e por isso ficam só no servidor.

## Passo 4. Publicar e conferir
1. Clique em **Deploy**.
2. Abra `https://SEU-SITE.vercel.app/api/faucet`. Deve aparecer `{"enabled":true,"amount":5}`. Se aparecer `"enabled":false`, a variável `FAUCET_PRIVATE_KEY` não foi lida: confira o nome e faça um novo deploy.
3. Conecte uma carteira vazia (ou crie uma passkey) e clique em "Get Testnet USDC". Deve chegar USDC de teste em segundos.

## Passo 5. Passkey no domínio novo
Passkeys ficam presas ao endereço do site. No Circle Console, registre o domínio novo (sem `https://`) em **Allowed Domain** da chave de cliente e em **Passkey Domain Name**.

## Cuidados
- A carteira da faucet deve ter **só USDC de teste**. Reabasteça quando o saldo cair (cada envio gasta 5 USDC e uma taxa mínima).
- Os limites da faucet (por carteira, por IP e por dia) ficam na memória do servidor e zeram quando ele reinicia. Servem para a testnet, não são uma defesa forte.
- Cada novo deploy a partir do GitHub atualiza o site. As publicações feitas pelo Arc Studio continuam funcionando, mas sem as funções de servidor.
