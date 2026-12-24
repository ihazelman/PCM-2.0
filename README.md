# PCM 2.1 — Planejamento e Controle de Materiais Offshore

Aplicação web estática (HTML + JavaScript) com Firebase Authentication e Firestore.

| Arquivo | Conteúdo |
|---|---|
| `login.html` | Entrada e cadastro |
| `home.html` | Workspaces e gestão de usuários |
| `index.html` | Materiais, contentores, oficina e Load Out |
| `css/theme.css` | Cores e visual, claro e escuro (sobre `css/styles.css`) |
| `js/common.js` | Configuração, tema, datas, CSV e sincronização |
| `firestore.rules` | Regras de acesso do banco |

## Publicação da 2.1

1. Na versão atual, gere um **Backup** de cada workspace.
2. No Console do Firebase, confirme em `pcm_users` que existe ao menos um usuário com `role: "admin"`.
3. Publique os arquivos do site.
4. Em seguida, copie `firestore.rules` para **Firestore Database > Regras** e publique.
   O cadastro da versão 2.0 deixa de funcionar com essas regras; por isso o site vai primeiro.
5. Peça a todos que recarreguem a página. Não use a 2.0 e a 2.1 ao mesmo tempo: a 2.0 sobrescreve a lista inteira ao salvar.

## Perfis

| Perfil | Acesso |
|---|---|
| Admin | Tudo, incluindo workspaces e usuários |
| Supervisor | Edita os dados dos workspaces |
| Usuário | Somente consulta e exportação |
| Pendente | Sem acesso, aguardando aprovação em Home > Usuários |
| Bloqueado | Sem acesso |

O primeiro administrador de uma instalação nova é definido no console: altere `role` para `admin` no documento dele em `pcm_users`.

## Limite conhecido

Cada tabela de um workspace é um único documento do Firestore, com limite de 1 MiB.

## Testes

Com Node.js 18 ou superior: `node --test tests/common.test.js`
