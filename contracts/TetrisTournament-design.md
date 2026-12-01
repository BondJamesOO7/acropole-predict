# TetrisTournament: design doc (v2: solo + duelo, 3 dificuldades)

## 1. Metadata

| Item | Valor |
| --- | --- |
| Status | Draft v2 (aguardando sua confirmação) |
| Chain | Arc Testnet (chain ID 5042002), USDC `0x3600000000000000000000000000000000000000`, 6 decimais |
| Linguagem | Solidity 0.8.28, Foundry, OpenZeppelin 5.x |
| Projeto | Projeto separado (contrato, servidor de validação e site próprios) |
| Revisões | [ ] Design  [ ] Segurança  [ ] Operação |

**O que mudou da v1:** dois modos de jogo (Solo diário e Duelo 1 contra 1) e escolha de dificuldade (Easy, Normal, Hard).

## 2. Action Items (living)

- Confirmar o risco da chave do servidor sem troca possível (seções 15 e 16).
- Confirmar as regras do duelo e das dificuldades (seção 10, "Decisões novas").
- Escolher a hospedagem do servidor de validação (seção 13).

## 3. Goals / Non-Goals

**Goals**
- **Solo (torneio diário):** cada jogador paga a entrada, escolhe a dificuldade e joga sozinho. O pote de cada dificuldade vai para os 3 melhores do dia (70% / 20% / 10%).
- **Duelo 1 contra 1:** dois jogadores apostam o mesmo valor, na mesma dificuldade e com a mesma sequência de peças. Quem fizer mais pontos leva os dois valores.
- **Dificuldade:** Easy, Normal e Hard. Cada uma tem seu próprio ranking e pote, então ninguém compete com score de outra dificuldade.
- Score validado fora da chain por um servidor que repete a partida e assina o resultado.
- O dinheiro nunca fica preso: dia sem score, duelo sem adversário ou duelo sem partida geram reembolso.
- Contrato fixo: sem dono, sem pausa, sem troca de chave, sem taxa.

**Non-Goals**
- Impedir bots (o servidor prova que a partida é legal, não que quem jogou é uma pessoa).
- Rodar o Tetris dentro do contrato.
- Taxa para o organizador, token próprio, NFTs, multichain, ranking que mistura dificuldades.
- **Mainnet.** Por enquanto o projeto vive só na testnet (Arc Testnet, USDC de teste). Uma versão para dinheiro real exigiria antes: troca de chave do servidor com multisig, auditoria independente e nova revisão deste plano.

## 4. Requirements

**Funcionais**
- F1. Entrar no torneio diário pagando `ENTRY_FEE` e escolhendo a dificuldade.
- F2. Cada ticket aceita um único score assinado pelo servidor.
- F3. O ranking de cada (dia, dificuldade) guarda os 3 melhores jogadores distintos. Empate: vence quem enviou primeiro.
- F4. Depois do prazo de envio, os premiados resgatam seus prêmios.
- F5. Se uma (dia, dificuldade) fechar sem nenhum score, cada ticket dela é reembolsado.
- F6. Criar um duelo escolhendo valor, dificuldade e, se quiser, o adversário. Se não escolher, qualquer pessoa pode aceitar.
- F7. Aceitar um duelo pagando o mesmo valor.
- F8. Cada duelista envia um score assinado. O vencedor resgata o total.
- F9. Duelo não aceito, ou sem nenhum score, devolve o valor a quem pagou.

**Segurança (testáveis)**
- S1. Nenhum caminho paga mais do que o dinheiro depositado naquele pote ou duelo.
- S2. Nenhum score é aceito sem assinatura válida do servidor para aquele jogador, ticket (ou duelo) e valor.
- S3. Um ticket ou um duelista não gera dois scores, dois prêmios nem dois reembolsos.
- S4. Ninguém retira dinheiro que não seja seu prêmio ou reembolso.
- S5. Um endereço bloqueado pelo USDC só impede o próprio saque.
- S6. A dificuldade de um ticket ou duelo é fixada na entrada e não muda.

## 5. Terminologia e atores

| Termo | Significado |
| --- | --- |
| Dia | `block.timestamp / 1 days` (UTC) |
| Dificuldade | 0 Easy, 1 Normal, 2 Hard. O contrato guarda só o número; a velocidade do jogo é definida pelo servidor e pelo site |
| Ticket | Direito de jogar uma partida solo, identificado por (dia, jogador, nonce) |
| Pote | Soma das entradas de um (dia, dificuldade) |
| Prazo de envio | Fim do dia + `SUBMIT_GRACE` (1 hora) |
| Corte de entrada | Últimos `ENTRY_CUTOFF` (30 min) do dia, quando não se entra mais |
| Duelo | Disputa entre dois jogadores, com valor igual dos dois lados |

| Ator | On/off-chain | Confiança | O que pode |
| --- | --- | --- | --- |
| Jogador | Onchain | Não confiável | Entrar, criar ou aceitar duelo, enviar score assinado, sacar |
| Servidor de validação | Off-chain, chave `scoreSigner` | Semi-confiável | Assina scores. Se a chave vazar, pode fraudar prêmios |
| Qualquer pessoa | Onchain | Não confiável | Chamar funções públicas; o dinheiro só vai para quem tem direito |

Não existe dono nem admin.

## 6. Linguagem e runtime

Solidity 0.8.28, EVM Cancun. OpenZeppelin 5.x: `SafeERC20`, `ReentrancyGuard`, `EIP712`, `ECDSA`. Contrato novo, sem fork.

## 7. Modelo de execução

Cada transação é atômica. As únicas chamadas externas são transferências de USDC (`SafeERC20`) em saques e reembolsos. Todas seguem: validar, marcar como pago, transferir (CEI) e têm `nonReentrant`.

## 8. Padrões e interfaces

ERC-20 (USDC) com `SafeERC20`. EIP-712 para scores assinados. EOA como signer.

## 9. Arquitetura

```mermaid
sequenceDiagram
    participant P as Jogador
    participant C as Contrato
    participant S as Servidor
    P->>C: solo: enter(dificuldade)  ou  duelo: createDuel / joinDuel
    C-->>P: Entered / DuelCreated / DuelJoined
    P->>S: pede sessão (ticket ou duelo)
    S->>C: lê o evento no RPC, confere dificuldade e valor
    S-->>P: semente (duelo: a mesma para os dois)
    P->>S: envia a partida (lista de movimentos)
    S->>S: repete a partida e calcula o score
    S-->>P: assinatura EIP-712
    P->>C: submitScore ou submitDuelScore
    Note over C: Depois do prazo
    P->>C: claimPrize / refund / claimDuel
```

**Fluxo de dinheiro**

| Passo | Quem move o quê | Invariante |
| --- | --- | --- |
| enter | Jogador paga `ENTRY_FEE` | `pot[dia][dif] += ENTRY_FEE` |
| claimPrize | Contrato paga o premiado | Prêmios pagos de um pote ≤ pote |
| refund (solo) | Contrato devolve a entrada | Só se aquele (dia, dif) fechou sem score; uma vez por ticket |
| createDuel / joinDuel | Cada duelista deposita o valor | `duel.pot = 2 x stake` quando ativo |
| claimDuel | Contrato paga vencedor, ou devolve a cada um | Soma paga ≤ depositado; uma vez por pessoa |

Invariante em repouso: saldo de USDC do contrato ≥ soma do que ainda é devido em potes e duelos abertos.

**Dependências:** USDC e RPC da Arc, servidor de validação e sua chave.

## 10. Design do contrato

**Constantes e imutáveis**

| Nome | Valor | Observação |
| --- | --- | --- |
| `usdc` | `0x3600...0000` | Imutável |
| `scoreSigner` | Endereço da chave do servidor | Imutável, sem troca |
| `ENTRY_FEE` | 1 USDC | Imutável, igual para as 3 dificuldades |
| `ENTRY_CUTOFF` / `SUBMIT_GRACE` | 30 min / 1 h | Constantes |
| `MAX_TICKETS_PER_PLAYER_PER_DAY` | 3 (somando as dificuldades) | Limita dano de bug ou fraude |
| `DIFFICULTIES` | 3 | Valores 0, 1, 2 |
| `MIN_DUEL_STAKE` / `MAX_DUEL_STAKE` | 1 USDC / 100 USDC | Limita o dano de uma chave vazada |
| `JOIN_WINDOW` | 1 hora | Prazo para alguém aceitar o duelo |
| `PLAY_WINDOW` | 1 hora | Prazo para os dois jogarem depois do aceite |
| Prêmios solo | 70% / 20% / 10% | Ver regra abaixo |

**Decisões novas (confirme ou mude)**
1. Cada dificuldade tem pote e ranking separados, com a mesma entrada de 1 USDC.
2. No duelo, os dois recebem a mesma sequência de peças e só podem pedir uma sessão cada.
3. Duelo: quem enviou score e o adversário não enviou ganha o total (o outro desistiu). Empate devolve o valor a cada um. Ninguém enviou: devolve a cada um.
4. Duelo aberto (sem adversário definido) pode ser aceito por qualquer pessoa, menos o próprio criador.

**Roles:** nenhuma.

**Storage**

| Variável | Tipo |
| --- | --- |
| `pot` | `mapping(uint256 dia => mapping(uint8 dif => uint256))` |
| `ticketCount` | `mapping(uint256 dia => mapping(address => uint8))` |
| `ticket` | `mapping(bytes32 ticketId => Ticket{uint8 dif; uint8 state})`, state: 0 livre, 1 score enviado, 2 reembolsado |
| `top` | `mapping(uint256 dia => mapping(uint8 dif => Entry[3]))`, `Entry{address player; uint128 score; bool paid}` |
| `scoresCount` | `mapping(uint256 dia => mapping(uint8 dif => uint32))` |
| `duels` | `mapping(uint256 id => Duel)`, `Duel{address a; address b; uint96 stake; uint8 dif; uint8 status; uint64 joinBy; uint64 playBy; uint128 scoreA; uint128 scoreB; bool subA; bool subB; bool paidA; bool paidB}` |
| `duelCount` | `uint256` |

`ticketId = keccak256(dia, jogador, nonce)`.

**Funções de escrita**

| Função | Quem | Efeito | Eventos | Reverte quando |
| --- | --- | --- | --- | --- |
| `enter(dif)` | Qualquer | Cobra `ENTRY_FEE`, emite ticket, soma ao pote | `Entered(dia, jogador, dif, nonce)` | `dif` inválida; corte de entrada; limite de tickets |
| `submitScore(dia, nonce, score, sig)` | Qualquer | Valida EIP-712, usa o ticket, atualiza o top 3 da dificuldade do ticket | `ScoreSubmitted(dia, jogador, dif, nonce, score)` | Prazo vencido; ticket inexistente ou usado; assinatura inválida |
| `claimPrize(dia, dif, pos)` | Qualquer, paga ao premiado | Paga o prêmio | `PrizeClaimed(...)` | Prazo de envio não terminou; posição vazia; já paga |
| `refund(dia, jogador, nonce)` | Qualquer, paga ao dono do ticket | Devolve a entrada | `Refunded(...)` | Prazo não terminou; aquele (dia, dif) teve score; ticket usado |
| `createDuel(dif, stake, opponent)` | Qualquer | Deposita `stake`, abre duelo (`opponent` zero = aberto) | `DuelCreated(id, a, opponent, dif, stake)` | `dif` ou `stake` fora do limite |
| `joinDuel(id)` | Adversário ou qualquer (se aberto) | Deposita o mesmo `stake`, ativa o duelo e abre `PLAY_WINDOW` | `DuelJoined(id, b)` | Prazo de aceite vencido; já ativo; é o criador; não é o adversário definido |
| `cancelDuel(id)` | Criador | Devolve o valor se ninguém aceitou | `DuelCancelled(id)` | Já foi aceito |
| `submitDuelScore(id, score, sig)` | Duelista | Valida EIP-712 e guarda o score | `DuelScoreSubmitted(id, jogador, score)` | Fora do prazo de jogo; quem chama não é duelista; já enviou; assinatura inválida |
| `claimDuel(id)` | Qualquer, paga a um duelista | Paga conforme o resultado | `DuelClaimed(id, jogador, valor)` | Duelo ainda em andamento; sem direito; já pago |

**Regra de prêmios solo:** 1 vencedor leva 100%. 2 vencedores: 70% e 30%. 3 vencedores: 70%, 20% e o resto do pote (10% mais sobras). O último colocado sempre recebe o restante, então não sobra pó.

**Regra do duelo (`claimDuel`):** ambos enviaram: maior score leva `2 x stake`; empate devolve `stake` a cada um. Só um enviou até o fim do prazo de jogo: ele leva `2 x stake`. Nenhum enviou: cada um recebe `stake`. Duelo não aceito até `joinBy`: o criador recebe `stake` (por `cancelDuel` ou `claimDuel`).

**Leitura:** `currentDay()`, `getTop(dia, dif)`, `potOf(dia, dif)`, `ticketsOf(dia, jogador)`, `getDuel(id)`, `submitDeadline(dia)`.

## 11. Deploy e inicialização

Construtor `(usdc, scoreSigner, entryFee)`. Sem inicialização posterior. A chave do servidor é criada no servidor e só o endereço público vai para o deploy.

## 12. Upgradeabilidade

Nenhuma. Para mudar regras, publica-se um contrato novo e o site passa a apontar para ele. O antigo termina seus dias e duelos.

## 13. Servidor de validação (fora da chain)

- Motor de Tetris determinístico em TypeScript (7-bag com semente), o mesmo código no navegador e no servidor.
- **Dificuldade:** curva de velocidade da queda de cada nível (Easy, Normal, Hard) definida no servidor. A dificuldade vem do ticket ou duelo lidos na chain, nunca do pedido do jogador.
- **Sessão solo:** o servidor lê o evento `Entered`, gera a semente e a guarda.
- **Sessão duelo:** a semente deriva do id do duelo, igual para os dois, e cada duelista pode abrir uma sessão só.
- Fim da partida: o jogador envia os movimentos, o servidor repete, rejeita jogadas impossíveis e calcula o score.
- Assina `Score(player, day, dif, nonce, score)` no solo e `DuelScore(id, player, score)` no duelo, em EIP-712.
- Limite de duração da sessão e de pedidos por carteira.
- Hospedagem: ainda a decidir. O preview do Arc Studio serve para testes; para ficar no ar precisa de uma hospedagem que rode servidor.

## 14. Chaves e assinaturas

| Chave | Onde fica | Para que serve |
| --- | --- | --- |
| `scoreSigner` | Segredo do servidor (variável de ambiente) | Só assinar scores |
| Carteira de deploy | Plataforma ou sua carteira de teste | Só publicar o contrato |

EIP-712 com domínio (nome, versão, chainId, contrato). Anti-repetição: nonce de ticket no solo; id do duelo mais jogador no duelo.

## 15. Segurança

| Risco | Aplica? | Mitigação |
| --- | --- | --- |
| Reentrância | Sim | CEI + `nonReentrant` nas transferências |
| Controle de acesso | Sim, sem roles | Só a assinatura do servidor autoriza score; duelo só aceita duelistas |
| Overflow | Solidity 0.8 | Sem `unchecked` previsto |
| Retorno externo | Sim | `SafeERC20` |
| Token com taxa | Não | USDC; valores fixos ou com limites |
| Replay de assinatura | Sim | Nonce, dia, duelo, domínio EIP-712, chainId; uso único |
| Front-running | Parcial | Enviar o score de outro é inofensivo. Em duelo, ver o score do adversário não ajuda: a partida já foi jogada e só se pode enviar uma vez |
| Oráculo / preço | Não | n/a |
| DoS | Sim | Sem loops sobre jogadores; saques individuais |
| Delegatecall / proxy | Não | Contrato fixo |
| Timestamp | Sim | Só para dias e prazos |
| Aprovações | Sim | O app aprova só o valor da entrada ou do duelo |
| Centralização | Sim | Seção 16 |
| USDC bloqueando um endereço | Sim | Saque individual |
| Conluio em duelo (mesma pessoa nos dois lados) | Sim | Sem ganho: o dinheiro volta para a própria pessoa |
| Duelista abandona após ver que vai perder | Sim | Quem não enviar score perde para quem enviou |
| Servidor offline | Sim | Solo: sem nenhum score no pote, reembolso. Duelo sem nenhum score, reembolso |

## 16. Modelo de confiança

| Ator | Dano máximo se comprometido | Mitigação | Detecção |
| --- | --- | --- | --- |
| `scoreSigner` | Assinar scores falsos e levar os prêmios solo e os duelos que enfrentar. Duelo é limitado a 100 USDC por duelo. **Para sempre**, porque não há troca de chave nem pausa | Segredo no servidor, nunca em código; troca só publicando contrato novo; valores baixos em testnet | Scores muito acima do normal em `ScoreSubmitted` e `DuelScoreSubmitted` |
| Servidor com bug | Aceitar partida inválida ou rejeitar válida | Motor compartilhado e testes de repetição | Comparar com histórico |
| Jogador | Perder a própria entrada | n/a | n/a |

**Decisão a confirmar:** sem troca de chave e sem pausa, uma chave vazada não tem remédio dentro do contrato. Em testnet isso é aceitável. Para dinheiro real, eu recomendo troca de chave controlada por multisig com atraso.

## 17. Emergência e circuit breakers

Não existe pausa nem resgate. O freio é o site parar de apontar para o contrato e o servidor parar de assinar. Isso leva a reembolso nos potes sem score e nos duelos sem score.

## 18. Cenários de falha

| Cenário | Resultado |
| --- | --- |
| Servidor cai o dia inteiro | Potes sem score: reembolso depois do prazo de envio. Duelos sem score: reembolso |
| Servidor cai no meio de um duelo, depois que um duelista já enviou | O duelista que enviou ganha o total; o outro perde por não ter enviado (risco aceito; aparece nos avisos do site) |
| Servidor cai parte do dia no solo | Quem já enviou fica no ranking; quem não conseguiu enviar perde a entrada |
| Duelo nunca aceito | Criador cancela ou recebe de volta depois de `joinBy` |
| Empate no duelo | Cada um recebe seu valor |
| Só 1 ou 2 pontuadores no solo | Divisão conforme a regra da seção 10 |
| Jogador paga e nunca joga | Perde a entrada (evita comprar e desistir) |
| Duplo envio do mesmo ticket ou duelista | A segunda chamada reverte |

## 19. Prioridades e tradeoffs

| Decisão | Alternativa rejeitada | Motivo |
| --- | --- | --- |
| Sem admin | Dono com pausa e troca de chave | Você pediu máxima confiança; custo: risco da chave |
| Servidor assina o score | Você define o vencedor | Mais seguro; custo: servidor para manter |
| Potes separados por dificuldade | Um pote com pontos ajustados por dificuldade | Mais justo e mais simples de explicar |
| Duelo com semente igual | Sementes diferentes | Mesma sorte para os dois |
| Duelo: quem não envia perde | Reembolsar sempre | Impede desistir só para evitar derrota |
| Saque por pull | Contrato paga a todos | Evita travar por um endereço bloqueado |
| Limite de 3 tickets e valores de duelo limitados | Sem limites | Reduz dano de fraude ou bug |

## 20. Testes

- Foundry: caminhos felizes, todos os reverts, eventos, troca de dia, empates, 1/2/3 vencedores no solo, cada dificuldade separada, reembolsos, tickets reutilizados, assinaturas de outro jogador, outro dia ou outro duelo.
- Duelo: aceite, cancelamento, tempo esgotado, só um enviou, empate, ninguém enviou, adversário definido.
- Fuzz: prêmios nunca passam do pote; pagamentos de duelo nunca passam do depositado.
- Invariantes: saldo do contrato ≥ obrigações abertas.
- Slither e revisão de segurança antes do deploy.
- Servidor: testes de repetição com partidas legais e ilegais, nas 3 dificuldades.
- Comando: `forge test`.

## 21. Bibliotecas

| Biblioteca | Versão | Motivo |
| --- | --- | --- |
| OpenZeppelin Contracts | 5.x (já no projeto) | `SafeERC20`, `ReentrancyGuard`, `EIP712`, `ECDSA` |

## 22. Monitoramento

| Evento | Alerta |
| --- | --- |
| `ScoreSubmitted`, `DuelScoreSubmitted` | Score acima do teto esperado para a dificuldade |
| `PrizeClaimed`, `DuelClaimed` | Valor maior que o esperado |
| Dia ou duelo sem score | Servidor possivelmente fora do ar |

## 23. Stakeholders

Você (design e operação do servidor) e uma revisão independente antes de qualquer uso com dinheiro real.
