# Guia: ArcPredictionMarket no Arc Testnet (para iniciantes)

> AVISO DE SEGURANCA: use apenas carteiras de TESTE. Nunca coloque a chave privada de uma carteira de mainnet (com dinheiro real) em nenhum site, projeto ou arquivo. Nunca cole sua chave privada no chat.

## 1. O que e o contrato ArcPredictionMarket

Um mercado de previsao e um "palpite com dinheiro". Alguem cria uma pergunta, por exemplo "O BTC fecha acima de 100 mil ate sexta?". Pessoas apostam em SIM (YES) ou NAO (NO) usando USDC. Quando o prazo acaba, o resultado e informado e quem acertou divide o dinheiro de quem errou.

O contrato `ArcPredictionMarket.sol` e o "cofre e juiz automatico" desse jogo. Ele roda na blockchain, entao ninguem (nem voce) pode mexer no dinheiro de forma escondida. Ele faz:

1. Criar mercado: qualquer pessoa cria uma pergunta com data de encerramento. Quem cria vira o "resolvedor" daquele mercado.
2. Apostar: o usuario escolhe YES ou NO e envia USDC. So da para apostar antes do encerramento.
3. Resolver: depois do encerramento, o criador do mercado (ou o dono do contrato) informa se YES ou NO venceu. So pode resolver uma vez.
4. Resgatar (claim): quem apostou no lado vencedor recebe a sua aposta de volta mais uma parte proporcional do que foi apostado no lado perdedor.
5. Reembolso automatico (protecao): se ninguem resolver em 3 dias depois do encerramento, ou se ninguem apostou no lado vencedor, todos podem resgatar exatamente o que apostaram. O dinheiro nunca fica preso.

Como a divisao funciona (exemplo): total em YES = 100 USDC, total em NO = 300 USDC. YES vence. Quem apostou 10 USDC em YES tem 10% do lado vencedor e recebe 10% de 400 = 40 USDC.

Pontos importantes:
- Sem taxas. O contrato nao cobra nada e ninguem pode sacar o dinheiro dos usuarios.
- Quem resolve e confiavel: o contrato nao descobre o resultado real sozinho. O criador do mercado informa. Para teste isso e suficiente; em producao seria preciso um oraculo.
- Pequenos restos de arredondamento (centavos de fracao) ficam no contrato.
- Para apostar o usuario faz 2 transacoes: primeiro "approve" (autorizar o contrato a usar o USDC) e depois "bet". O frontend precisa fazer essas duas.

## 2. Precisa usar um codigo oficial da Circle?

Nao. Nao existe um contrato oficial de mercado de previsao da Circle. O codigo foi escrito para voce em `contracts/ArcPredictionMarket.sol` neste projeto, usando bibliotecas oficiais OpenZeppelin (seguras e muito usadas). Ele passou por revisao de seguranca e 56 testes automaticos. Isso ajuda, mas NAO substitui uma auditoria profissional paga se um dia for usar dinheiro real.

## 3. Dados do Arc Testnet

| Item | Valor |
| --- | --- |
| Nome da rede | Arc Testnet |
| RPC | https://rpc.testnet.arc.io |
| Chain ID | 5042002 (hex 0x4CEF52) |
| Moeda de gas | USDC (nao precisa de ETH) |
| Explorer | https://explorer.testnet.arc.io |
| Endereco do USDC | 0x3600000000000000000000000000000000000000 |
| Decimais do USDC | 6 (1 USDC = 1000000) |
| Faucet | https://faucet.circle.com |

Atencao: no Arc o USDC e tambem o token de gas. Para taxas e para apostar voce usa o mesmo saldo. Para apostas, sempre use 6 decimais (ex.: 5 USDC = 5000000).

Para adicionar a rede na MetaMask: Configuracoes > Redes > Adicionar rede manualmente > preencha nome, RPC, Chain ID 5042002, simbolo USDC e o explorer acima.

## 4. USDC de teste (faucet)

1. Abra https://faucet.circle.com
2. Escolha a rede Arc Testnet e o token USDC.
3. Cole o endereco publico da sua carteira (o 0x..., NUNCA a chave privada).
4. Confirme e aguarde. Se estiver usando o Arc Studio, tambem pode usar o botao "Get test USDC" na barra lateral.

## 5. Deploy (ja feito para voce)

O contrato JA FOI PUBLICADO no Arc Testnet:

- Endereco do contrato: `0x39957a46115c33ebd09dd7d958c6912dec00884b`
- Ver no explorer: https://explorer.testnet.arc.io/address/0x39957a46115c33ebd09dd7d958c6912dec00884b
- Token usado nas apostas: USDC 0x3600000000000000000000000000000000000000

Voce nao precisa fazer deploy novamente. Detalhe: o "dono" (owner) desse deploy e uma carteira da plataforma, nao a sua. Isso so afeta o poder extra de resolver mercados como reserva. Cada criador de mercado continua podendo resolver o proprio mercado. Se quiser ser o dono do contrato, faca o deploy com a sua carteira (secao 5.1).

### 5.1 (Opcional) Deploy com a sua carteira usando Remix

Voce vai precisar da chave privada? NAO para o Remix: ele usa sua carteira (MetaMask) e pede aprovacao na tela. Voce nunca digita a chave privada. Use uma carteira de TESTE.

1. Instale a MetaMask, crie uma carteira NOVA so para teste e adicione a rede Arc Testnet (secao 3).
2. Pegue USDC de teste (secao 4) para pagar o gas.
3. Abra https://remix.ethereum.org
4. Em File Explorer crie o arquivo `ArcPredictionMarket.sol` e cole o conteudo de `contracts/ArcPredictionMarket.sol` deste projeto.
5. Aba "Solidity Compiler": escolha compilador 0.8.28, clique em Compile.
6. Aba "Deploy & Run": em Environment escolha "Injected Provider - MetaMask" (confirme que aparece Custom (5042002)).
7. Contract: ArcPredictionMarket. Nos campos do construtor preencha:
   - `_usdc` (ou nome parecido): 0x3600000000000000000000000000000000000000
   - `initialOwner`: o endereco da SUA carteira de teste
8. Clique Deploy, confirme na MetaMask. O endereco novo aparece em "Deployed Contracts". Copie.

## 6. Onde colocar o endereco no frontend

Seu site (arc-prediction-market.vercel.app) mostra a mensagem "Deploy contract to enable real betting - paste the deployed address here". Eu nao tenho acesso ao codigo do seu repositorio da Vercel, entao o caminho exato depende de como ele foi feito. Os lugares mais comuns:

1. Variavel de ambiente na Vercel (mais comum): Vercel > seu projeto arc-prediction-market > Settings > Environment Variables. Procure uma variavel com nome parecido com `VITE_CONTRACT_ADDRESS` ou `NEXT_PUBLIC_MARKET_ADDRESS`. Cole `0x39957a46115c33ebd09dd7d958c6912dec00884b` como valor, salve e faca Redeploy do projeto (Deployments > ... > Redeploy).
2. No codigo: procure no repositorio por `ArcPredictionMarket`, `CONTRACT_ADDRESS` ou `0x000000`. Troque pelo endereco acima, faca commit; a Vercel publica sozinha.
3. Campo na tela do site: se o site tiver um campo para colar, cole o endereco la.

O frontend tambem precisa do ABI (a "lista de botoes" do contrato). Ele esta em `docs/ArcPredictionMarket.abi.json` neste projeto. Os nomes das funcoes que o frontend deve chamar:

- `createMarket(string question, uint64 closeTime)` closeTime em segundos Unix (futuro)
- `bet(uint256 marketId, bool isYes, uint256 amount)` precisa de `approve` do USDC antes
- `resolve(uint256 marketId, bool yesWins)`
- `claim(uint256 marketId)`
- leitura: `marketCount()`, `getMarket(id)`, `getUserPosition(id, user)`, `previewPayout(id, user)`, `isRefundable(id)`

Se o seu frontend foi escrito esperando outros nomes de funcao, ele nao vai conversar com este contrato. Nesse caso me diga e eu adapto o contrato ou o frontend.

## 7. Checklist de testes

Use carteiras de teste (ideal: duas carteiras diferentes, A e B).

- [ ] 1. Abrir o site, clicar em Conectar carteira, aprovar na MetaMask.
- [ ] 2. A rede mostrada e Arc Testnet (5042002). Se pedir, aceitar trocar de rede.
- [ ] 3. Saldo de USDC aparece (pegue no faucet se zero).
- [ ] 4. A mensagem "Deploy contract to enable real betting" sumiu.
- [ ] 5. Criar mercado com pergunta e encerramento em 5 a 10 minutos. Confirmar a transacao. O mercado aparece na lista.
- [ ] 6. Carteira A: apostar 1 USDC em YES. Aparecem 2 confirmacoes (approve e bet). O total de YES sobe.
- [ ] 7. Carteira B: apostar 1 USDC em NO. O total de NO sobe.
- [ ] 8. Tentar apostar depois do encerramento: deve ser recusado.
- [ ] 9. Tentar resolver ANTES do encerramento: deve ser recusado.
- [ ] 10. Resolver como criador depois do encerramento (por exemplo YES).
- [ ] 11. Tentar resolver com a carteira B (nao criadora): deve ser recusado.
- [ ] 12. Carteira A resgata (claim): recebe 2 USDC (a aposta dela mais a da B).
- [ ] 13. Carteira B tenta resgatar: deve ser recusado (perdeu).
- [ ] 14. Tentar resgatar duas vezes: segunda deve ser recusada.
- [ ] 15. Mercado sem resolucao: depois de 3 dias do encerramento, todos conseguem resgatar o valor apostado (reembolso).
- [ ] 16. Conferir as transacoes no explorer https://explorer.testnet.arc.io

## 8. Lembretes de seguranca

- Chave privada: so seria necessaria em deploy por linha de comando (Foundry/Hardhat). No caminho recomendado (Remix + MetaMask) voce nao digita a chave privada.
- Nunca use chave de carteira de mainnet. Crie uma carteira so para testes.
- Nunca cole chave privada ou frase de recuperacao no chat, no GitHub ou na Vercel.
- Este contrato e para TESTNET. Para dinheiro real, e necessaria auditoria profissional independente.
