const SUPABASE_URL = "https://ainrqzyoohdrfzlkhftr.supabase.co";
const SUPABASE_KEY = "sb_publishable_ymwM9aStc6Iuq_s-0-r-7A_h7aq6TuP";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const loginScreen = document.getElementById("loginScreen");
const app = document.getElementById("app");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const logoutButton = document.getElementById("logoutButton");

const EMAIL_ADMIN = "julliussouza@gmail.com";

let pacientes = [];
let alunos = [];
let agendamentos = [];
let lancamentos = [];
let presencas = [];
let colaboradores = [];
let prontuariosSalvos = [];

let tipoAtual = "";
let agendamentoEditandoId = null;

let prontuarioAtual = null;
let evolucoesAtuais = [];
let relatorioAtual = null;

let usuarioAtual = null;
let isAdmin = false;
let perfilCarregado = false;

// ==========================================
// LOGIN E PERFIL
// ==========================================

loginForm.addEventListener("submit", async function(event) {
  event.preventDefault();

  loginMessage.textContent = "Verificando acesso...";

  const { error } = await db.auth.signInWithPassword({
    email: document.getElementById("loginEmail").value.trim(),
    password: document.getElementById("loginPassword").value
  });

  if (error) {
    loginMessage.textContent = "E-mail ou senha incorretos.";
    console.error(error);
    return;
  }

  loginMessage.textContent = "";
  await iniciarSistema();
});

logoutButton.addEventListener("click", async function() {
  await db.auth.signOut();
  mostrarLogin();
});

function mostrarLogin() {
  loginScreen.hidden = false;
  app.hidden = true;

  usuarioAtual = null;
  isAdmin = false;
  perfilCarregado = false;
}

async function iniciarSistema() {
  const { data, error } = await db.auth.getUser();

  if (error || !data.user) {
    mostrarLogin();
    return;
  }

  usuarioAtual = data.user;

  const perfilOk = await carregarPerfilUsuario();

  if (!perfilOk) {
    await db.auth.signOut();
    mostrarLogin();
    return;
  }

  aplicarPermissoesInterface();

  loginScreen.hidden = true;
  app.hidden = false;

  await carregarTudo();
}

async function carregarPerfilUsuario() {
  if (!usuarioAtual) return false;

  const email = String(usuarioAtual.email || "").toLowerCase();

  if (email === EMAIL_ADMIN.toLowerCase()) {
    isAdmin = true;
    perfilCarregado = true;
    return true;
  }

  isAdmin = false;

  const { data, error } = await db
    .from("colaboradores")
    .select("id, user_id, nome, email, ativo")
    .eq("user_id", usuarioAtual.id)
    .eq("ativo", true)
    .maybeSingle();

  if (error) {
    console.error("Erro ao consultar perfil do colaborador:", error);
    loginMessage.textContent =
      "Não foi possível verificar sua autorização. Entre em contato com o administrador.";
    return false;
  }

  if (!data) {
    loginMessage.textContent =
      "Seu acesso não está autorizado ou foi desativado. Entre em contato com Julio.";
    return false;
  }

  usuarioAtual.perfil = data;
  perfilCarregado = true;

  return true;
}

function aplicarPermissoesInterface() {
  const navFinanceiro = document.getElementById("navFinanceiro");
  const navColaboradores = document.getElementById("navColaboradores");
  const dashboardFinanceCard = document.getElementById("dashboardFinanceCard");
  const quickFinanceButton = document.getElementById("quickFinanceButton");
  const relatorioFinanceiroPanel = document.getElementById("relatorioFinanceiroPanel");

  if (navFinanceiro) navFinanceiro.hidden = !isAdmin;
  if (navColaboradores) navColaboradores.hidden = !isAdmin;

  if (dashboardFinanceCard) dashboardFinanceCard.hidden = !isAdmin;
  if (quickFinanceButton) quickFinanceButton.hidden = !isAdmin;
  if (relatorioFinanceiroPanel) relatorioFinanceiroPanel.hidden = !isAdmin;

  const nome = isAdmin
    ? "JULIO CARNEIRO"
    : (usuarioAtual?.perfil?.nome || "Colaborador");

  const helloTitle = document.getElementById("helloTitle");
  const helloSubtitle = document.getElementById("helloSubtitle");
  const userName = document.getElementById("userName");
  const userRole = document.getElementById("userRole");
  const userInitials = document.getElementById("userInitials");

  if (helloTitle) {
    helloTitle.textContent = "Olá, " + nome + "!";
  }

  if (helloSubtitle) {
    helloSubtitle.textContent = isAdmin
      ? "Bem-vindo ao seu sistema de gestão."
      : "Bem-vindo ao sistema de gestão.";
  }

  if (userName) userName.textContent = nome;
  if (userRole) userRole.textContent = isAdmin ? "Administrador" : "Colaborador";

  if (userInitials) {
    userInitials.textContent = nome
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map(parte => parte[0])
      .join("")
      .toUpperCase();
  }
}

async function verificarLogin() {
  const { data, error } = await db.auth.getSession();

  if (error || !data.session) {
    mostrarLogin();
    return;
  }

  await iniciarSistema();
}

db.auth.onAuthStateChange(function(event, session) {
  if (event === "SIGNED_OUT" || !session) {
    mostrarLogin();
  }
});

// ==========================================
// NAVEGAÇÃO
// ==========================================

document.querySelectorAll(".nav button[data-page]").forEach(function(botao) {
  botao.addEventListener("click", async function() {
    const paginaNome = botao.dataset.page;

    if (!perfilCarregado) return;

    if (paginaNome === "financeiro" && !isAdmin) {
      alert("Você não tem permissão para acessar o Financeiro.");
      return;
    }

    if (paginaNome === "colaboradores" && !isAdmin) {
      alert("Somente o administrador pode acessar os colaboradores.");
      return;
    }

    document.querySelectorAll(".nav button").forEach(function(item) {
      item.classList.remove("active");
    });

    document.querySelectorAll(".page").forEach(function(item) {
      item.classList.remove("active");
    });

    botao.classList.add("active");

    const pagina = document.getElementById(paginaNome);
    if (pagina) pagina.classList.add("active");

    if (paginaNome === "prontuario") {
      carregarProntuarioPacientes();
    }

    if (paginaNome === "relatorios") {
      gerarRelatorios();
    }

    if (paginaNome === "colaboradores" && isAdmin) {
      await carregarColaboradores();
    }
  });
});

// ==========================================
// CARREGAR DADOS
// ==========================================

async function carregarTudo() {
  if (!perfilCarregado) return;

  const tarefas = [
    carregarPacientes(),
    carregarAlunos(),
    carregarAgendamentos(),
    carregarPresencas()
  ];

  if (isAdmin) {
    tarefas.push(carregarFinanceiro());
  } else {
    lancamentos = [];
  }

  await Promise.all(tarefas);

  await carregarListaProntuarios();

  carregarProntuarioPacientes();
  renderizarAgenda();
  renderizarPresencas();
  atualizarIndicadores();
}

async function carregarPacientes() {
  const { data, error } = await db
    .from("pacientes_fisioterapia")
    .select("*")
    .order("nome");

  if (error) {
    return mostrarErro("Não foi possível carregar os pacientes.", error);
  }

  pacientes = data || [];
  renderizarPacientes();
}

async function carregarAlunos() {
  const { data, error } = await db
    .from("alunos_pilates")
    .select("*")
    .order("nome");

  if (error) {
    return mostrarErro("Não foi possível carregar os alunos.", error);
  }

  alunos = data || [];
  renderizarAlunos();
}

async function carregarAgendamentos() {
  const { data, error } = await db
    .from("agendamentos")
    .select("*")
    .order("data_hora");

  if (error) {
    return mostrarErro("Não foi possível carregar a agenda.", error);
  }

  agendamentos = data || [];
  renderizarAgenda();
}

async function carregarFinanceiro() {
  if (!isAdmin) {
    lancamentos = [];
    return;
  }

  const { data, error } = await db
    .from("lancamentos_financeiros")
    .select("*")
    .order("data_lancamento", { ascending: false });

  if (error) {
    return mostrarErro("Não foi possível carregar o financeiro.", error);
  }

  lancamentos = data || [];
  renderizarFinanceiro();
}

async function carregarPresencas() {
  const { data, error } = await db
    .from("controle_presencas")
    .select("*")
    .order("data_atendimento", { ascending: false });

  if (error) {
    return mostrarErro("Não foi possível carregar as frequências.", error);
  }

  presencas = data || [];
  renderizarPresencas();
}

// ==========================================
// INDICADORES
// ==========================================

function atualizarIndicadores() {
  colocarTexto("pcount", pacientes.length);
  colocarTexto("scount", alunos.length);
  colocarTexto("acount", agendamentos.length);

  if (!isAdmin) return;

  let receitas = 0;
  let despesas = 0;

  lancamentos.forEach(function(item) {
    const valor = Number(item.valor) || 0;

    if (item.tipo === "Receita") receitas += valor;
    if (item.tipo === "Despesa") despesas += valor;
  });

  const saldo = receitas - despesas;

  colocarTexto("balance", moeda(saldo));
  colocarTexto("incomeTotal", moeda(receitas));
  colocarTexto("expenseTotal", moeda(despesas));
  colocarTexto("financeBalance", moeda(saldo));
}

function moeda(valor) {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

// ==========================================
// PACIENTES
// ==========================================

function renderizarPacientes() {
  const tbody = document.querySelector("#ptable tbody");
  const vazio = document.getElementById("patientEmpty");

  if (!tbody || !vazio) return;

  tbody.innerHTML = "";

  pacientes.forEach(function(paciente) {
    const linha = document.createElement("tr");

    linha.innerHTML = `
      <td>${esc(paciente.nome)}</td>
      <td>${esc(paciente.telefone || "—")}</td>
      <td>${esc(paciente.tipo_atendimento || "—")}</td>
      <td>${paciente.ativo === false ? "Inativo" : "Ativo"}</td>
    `;

    tbody.appendChild(linha);
  });

  vazio.hidden = pacientes.length > 0;
}

// ==========================================
// ALUNOS
// ==========================================

function renderizarAlunos() {
  const tbody = document.querySelector("#stable tbody");
  const vazio = document.getElementById("studentEmpty");

  if (!tbody || !vazio) return;

  tbody.innerHTML = "";

  alunos.forEach(function(aluno) {
    const linha = document.createElement("tr");

    linha.innerHTML = `
      <td>${esc(aluno.nome)}</td>
      <td>${esc(aluno.plano || "—")}</td>
      <td>${esc(aluno.turma || "—")}</td>
      <td>${aluno.ativo === false ? "Inativo" : "Ativo"}</td>
    `;

    tbody.appendChild(linha);
  });

  vazio.hidden = alunos.length > 0;
}

// ==========================================
// AGENDA
// ==========================================

function nomeAgendamento(item) {
  if (item.modalidade === "Fisioterapia") {
    const pessoa = pacientes.find(p => Number(p.id) === Number(item.paciente_id));
    return pessoa ? pessoa.nome : "Paciente não encontrado";
  }

  const pessoa = alunos.find(a => Number(a.id) === Number(item.aluno_id));
  return pessoa ? pessoa.nome : "Aluno não encontrado";
}

function renderizarAgenda() {
  const caixaHoje = document.getElementById("agendaItems");
  const caixaCompleta = document.getElementById("agendaItems2");

  if (!caixaHoje || !caixaCompleta) return;

  caixaHoje.innerHTML = "";
  caixaCompleta.innerHTML = "";

  const hoje = dataHoje();

  const doDia = agendamentos.filter(function(item) {
    return String(item.data_hora).slice(0, 10) === hoje;
  });

  const lista = [...agendamentos].sort(function(a, b) {
    return new Date(a.data_hora) - new Date(b.data_hora);
  });

  if (!doDia.length) caixaHoje.textContent = "Nenhum agendamento para hoje.";
  if (!lista.length) caixaCompleta.textContent = "Nenhum agendamento cadastrado.";

  doDia.forEach(item => caixaHoje.appendChild(criarItemAgenda(item)));
  lista.forEach(item => caixaCompleta.appendChild(criarItemAgenda(item)));
}

function criarItemAgenda(item) {
  const elemento = document.createElement("div");
  elemento.className = "item";

  const data = new Date(item.data_hora);

  const horario = data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit"
  });

  const informacao = document.createElement("div");
  const titulo = document.createElement("b");
  const detalhe = document.createElement("small");
  const hora = document.createElement("time");
  const status = document.createElement("span");

  hora.textContent = horario;
  titulo.textContent = nomeAgendamento(item);
  detalhe.textContent = item.modalidade + " • " + (item.status || "Agendado");
  status.textContent = item.status || "Agendado";
  status.className = "status blue";

  informacao.append(titulo, detalhe);
  elemento.append(hora, informacao, status);

  const botoes = document.createElement("div");
  botoes.style.display = "flex";
  botoes.style.gap = "6px";
  botoes.style.marginTop = "8px";

  const editar = document.createElement("button");
  editar.type = "button";
  editar.textContent = "Editar";
  editar.style.padding = "7px 12px";
  editar.style.cursor = "pointer";
  editar.addEventListener("click", () => editarAgendamento(item.id));

  const excluir = document.createElement("button");
  excluir.type = "button";
  excluir.textContent = "Excluir";
  excluir.style.padding = "7px 12px";
  excluir.style.cursor = "pointer";
  excluir.style.color = "#b42318";
  excluir.addEventListener("click", () => excluirAgendamento(item.id));

  botoes.append(editar, excluir);
  elemento.appendChild(botoes);

  return elemento;
}

// ==========================================
// EDITAR AGENDAMENTO
// ==========================================

function editarAgendamento(id) {
  const item = agendamentos.find(a => Number(a.id) === Number(id));

  if (!item) return alert("Agendamento não encontrado.");

  agendamentoEditandoId = item.id;
  openForm("appointment");

  const campos = document.getElementById("fields");

  campos.querySelector('[name="modalidade"]').value = item.modalidade;
  atualizarCampoPessoa(item.modalidade);

  const pessoaId = item.modalidade === "Fisioterapia"
    ? item.paciente_id
    : item.aluno_id;

  campos.querySelector('[name="pessoa_id"]').value = pessoaId;

  const data = new Date(item.data_hora);

  campos.querySelector('[name="data"]').value =
    data.getFullYear() + "-" +
    String(data.getMonth() + 1).padStart(2, "0") + "-" +
    String(data.getDate()).padStart(2, "0");

  campos.querySelector('[name="hora"]').value =
    String(data.getHours()).padStart(2, "0") + ":" +
    String(data.getMinutes()).padStart(2, "0");

  campos.querySelector('[name="profissional"]').value = item.profissional || "";
  campos.querySelector('[name="status"]').value = item.status || "Agendado";
  campos.querySelector('[name="recorrencia"]').value = item.recorrencia || "";
  campos.querySelector('[name="observacoes"]').value = item.observacoes || "";

  document.getElementById("formtitle").textContent = "Editar agendamento";
}

function atualizarCampoPessoa(modalidade) {
  const campoPessoaElemento = document.getElementById("personField");

  if (!campoPessoaElemento) return;

  if (!modalidade) {
    campoPessoaElemento.innerHTML = `
      <label>Selecione primeiro a modalidade</label>
      <select disabled><option>Selecione a modalidade acima</option></select>
    `;
    return;
  }

  const lista = modalidade === "Fisioterapia" ? pacientes : alunos;

  campoPessoaElemento.innerHTML = `
    <div class="field full">
      <label>${modalidade === "Fisioterapia" ? "Paciente" : "Aluno"}</label>
      <select name="pessoa_id" required>
        <option value="">Selecione</option>
        ${lista.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}
      </select>
    </div>
  `;
}

// ==========================================
// EXCLUIR AGENDAMENTO
// ==========================================

async function excluirAgendamento(id) {
  const item = agendamentos.find(a => Number(a.id) === Number(id));

  if (!item) return alert("Agendamento não encontrado.");

  if (!confirm("Deseja realmente excluir o agendamento de " + nomeAgendamento(item) + "?")) {
    return;
  }

  const { error } = await db
    .from("agendamentos")
    .delete()
    .eq("id", id);

  if (error) {
    console.error(error);
    alert("Não foi possível excluir: " + error.message);
    return;
  }

  alert("Agendamento excluído.");
  await carregarTudo();
}

// ==========================================
// FINANCEIRO
// ==========================================

function renderizarFinanceiro() {
  if (!isAdmin) return;

  const tbody = document.querySelector("#ftable tbody");
  const vazio = document.getElementById("financeEmpty");

  if (!tbody || !vazio) return;

  tbody.innerHTML = "";

  lancamentos.forEach(function(item) {
    const linha = document.createElement("tr");

    const vencimento = item.vencimento
      ? formatarData(item.vencimento)
      : "—";

    linha.innerHTML = `
      <td>${esc(item.descricao)}</td>
      <td>${esc(item.modalidade || "—")}</td>
      <td>${esc(item.tipo)}</td>
      <td>${moeda(item.valor)}</td>
      <td>${vencimento}</td>
      <td>${esc(item.status || "—")}</td>
    `;

    tbody.appendChild(linha);
  });

  vazio.hidden = lancamentos.length > 0;
}

// ==========================================
// FREQUÊNCIAS
// ==========================================

function renderizarPresencas() {
  const tabelaFisio = document.querySelector("#attendanceFisioTable tbody");
  const tabelaPilates = document.querySelector("#attendancePilatesTable tbody");
  const vazioFisio = document.getElementById("attendanceFisioEmpty");
  const vazioPilates = document.getElementById("attendancePilatesEmpty");

  if (!tabelaFisio || !tabelaPilates || !vazioFisio || !vazioPilates) return;

  tabelaFisio.innerHTML = "";
  tabelaPilates.innerHTML = "";

  const registrosFisio = presencas.filter(p => p.modalidade === "Fisioterapia");
  const registrosPilates = presencas.filter(p => p.modalidade === "Pilates");

  registrosFisio.forEach(function(item) {
    const pessoa = pacientes.find(p => Number(p.id) === Number(item.paciente_id));
    const linha = document.createElement("tr");

    linha.innerHTML = `
      <td>${esc(pessoa ? pessoa.nome : "Paciente não encontrado")}</td>
      <td>${formatarData(item.data_atendimento)}</td>
      <td>${esc(item.status)}</td>
      <td>${esc(item.observacoes || "—")}</td>
    `;

    tabelaFisio.appendChild(linha);
  });

  registrosPilates.forEach(function(item) {
    const pessoa = alunos.find(a => Number(a.id) === Number(item.aluno_id));
    const linha = document.createElement("tr");

    linha.innerHTML = `
      <td>${esc(pessoa ? pessoa.nome : "Aluno não encontrado")}</td>
      <td>${formatarData(item.data_atendimento)}</td>
      <td>${esc(item.status)}</td>
      <td>${esc(item.observacoes || "—")}</td>
    `;

    tabelaPilates.appendChild(linha);
  });

  vazioFisio.hidden = registrosFisio.length > 0;
  vazioPilates.hidden = registrosPilates.length > 0;
}

// ==========================================
// RELATÓRIOS
// ==========================================

function gerarRelatorios() {
  const inicio = document.getElementById("relatorioInicio")?.value || "";
  const fim = document.getElementById("relatorioFim")?.value || "";
  const modalidade = document.getElementById("relatorioModalidade")?.value || "Todas";
  const mensagem = document.getElementById("relatorioMensagem");

  if (inicio && fim && inicio > fim) {
    if (mensagem) mensagem.textContent = "A data inicial não pode ser posterior à data final.";
    return;
  }

  function dentroDoPeriodo(data) {
    if (!data) return false;

    const dia = String(data).slice(0, 10);

    if (inicio && dia < inicio) return false;
    if (fim && dia > fim) return false;

    return true;
  }

  function modalidadeIncluida(valor) {
    return modalidade === "Todas" || valor === modalidade;
  }

  const pacientesAtivos = modalidadeIncluida("Fisioterapia")
    ? pacientes.filter(p => p.ativo !== false).length
    : 0;

  const alunosAtivos = modalidadeIncluida("Pilates")
    ? alunos.filter(a => a.ativo !== false).length
    : 0;

  const presencasFiltradas = presencas.filter(function(item) {
    return modalidadeIncluida(item.modalidade) &&
      dentroDoPeriodo(item.data_atendimento);
  });

  const totalPresencas = presencasFiltradas.filter(
    p => p.status === "Presente"
  ).length;

  const totalFaltas = presencasFiltradas.filter(
    p => p.status === "Falta" || p.status === "Falta justificada"
  ).length;

  const reposicoes = presencasFiltradas.filter(
    p => p.modalidade === "Pilates" && p.status === "Reposição pendente"
  ).length;

  let recebido = 0;
  let pendente = 0;
  let atrasado = 0;
  let despesas = 0;

  if (isAdmin) {
    const lancamentosFiltrados = lancamentos.filter(function(item) {
      return modalidadeIncluida(item.modalidade || "Geral") &&
        dentroDoPeriodo(item.data_lancamento);
    });

    recebido = lancamentosFiltrados
      .filter(item => item.tipo === "Receita" && item.status === "Pago")
      .reduce((total, item) => total + (Number(item.valor) || 0), 0);

    pendente = lancamentosFiltrados
      .filter(item => item.tipo === "Receita" && item.status === "Pendente")
      .reduce((total, item) => total + (Number(item.valor) || 0), 0);

    atrasado = lancamentosFiltrados
      .filter(item => item.tipo === "Receita" && item.status === "Atrasado")
      .reduce((total, item) => total + (Number(item.valor) || 0), 0);

    despesas = lancamentosFiltrados
      .filter(item => item.tipo === "Despesa" && item.status === "Pago")
      .reduce((total, item) => total + (Number(item.valor) || 0), 0);

    colocarTexto("relatorioRecebido", moeda(recebido));
    colocarTexto("relatorioPendente", moeda(pendente));
    colocarTexto("relatorioAtrasado", moeda(atrasado));
    colocarTexto("relatorioDespesas", moeda(despesas));
  }

  relatorioAtual = {
    inicio,
    fim,
    modalidade,
    pacientesAtivos,
    alunosAtivos,
    totalPresencas,
    totalFaltas,
    reposicoes,
    recebido,
    pendente,
    atrasado,
    despesas
  };

  colocarTexto("relatorioPacientes", pacientesAtivos);
  colocarTexto("relatorioAlunos", alunosAtivos);
  colocarTexto("relatorioPresencas", totalPresencas);
  colocarTexto("relatorioFaltas", totalFaltas);
  colocarTexto("relatorioReposicoes", reposicoes);

  const resumo = document.getElementById("relatorioResumo");

  if (resumo) {
    const periodo = inicio || fim
      ? `${inicio ? formatarData(inicio) : "Início não definido"} até ${fim ? formatarData(fim) : "Hoje"}`
      : "Todo o período";

    let texto =
      `Relatório de ${modalidade}. Período: ${periodo}. ` +
      `${totalPresencas} presença(s), ${totalFaltas} falta(s) e ` +
      `${reposicoes} reposição(ões) pendente(s).`;

    if (isAdmin) {
      texto +=
        ` Receitas recebidas: ${moeda(recebido)}.` +
        ` Receitas pendentes: ${moeda(pendente)}.` +
        ` Receitas atrasadas: ${moeda(atrasado)}.` +
        ` Despesas pagas: ${moeda(despesas)}.`;
    }

    resumo.textContent = texto;
  }

  if (mensagem) mensagem.textContent = "Relatórios atualizados com os dados cadastrados.";
}

function colocarTexto(id, valor) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.textContent = valor;
}

function imprimirRelatorios() {
  if (!relatorioAtual) gerarRelatorios();

  if (!relatorioAtual) {
    alert("Não foi possível gerar os relatórios. Verifique os filtros.");
    return;
  }

  const r = relatorioAtual;

  const periodo = r.inicio || r.fim
    ? `${r.inicio ? formatarData(r.inicio) : "Não definido"} até ${r.fim ? formatarData(r.fim) : "Não definido"}`
    : "Todo o período";

  const financeiroHTML = isAdmin ? `
    <h2>Financeiro</h2>
    <div class="item">Receitas recebidas: <strong>${moeda(r.recebido)}</strong></div>
    <div class="item">Receitas pendentes: <strong>${moeda(r.pendente)}</strong></div>
    <div class="item">Receitas atrasadas: <strong>${moeda(r.atrasado)}</strong></div>
    <div class="item">Despesas pagas: <strong>${moeda(r.despesas)}</strong></div>
  ` : "";

  const janela = window.open("", "_blank");

  if (!janela) {
    alert("O navegador bloqueou a janela de impressão. Permita pop-ups para este site.");
    return;
  }

  janela.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>Relatórios - Julio Carneiro</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          color: #243238;
          margin: 35px;
          line-height: 1.5;
        }
        h1, h2 { color: #004f49; }
        h1 {
          border-bottom: 2px solid #004f49;
          padding-bottom: 12px;
        }
        .item {
          border: 1px solid #ddd;
          border-radius: 8px;
          padding: 12px;
          margin: 10px 0;
        }
        @media print {
          body { margin: 15mm; }
        }
      </style>
    </head>
    <body>
      <h1>Relatório de Gestão</h1>
      <p><strong>Modalidade:</strong> ${esc(r.modalidade)}</p>
      <p><strong>Período:</strong> ${esc(periodo)}</p>

      <h2>Cadastros ativos</h2>
      <div class="item">Pacientes ativos: <strong>${r.pacientesAtivos}</strong></div>
      <div class="item">Alunos ativos: <strong>${r.alunosAtivos}</strong></div>

      <h2>Frequência</h2>
      <div class="item">Presenças: <strong>${r.totalPresencas}</strong></div>
      <div class="item">Faltas: <strong>${r.totalFaltas}</strong></div>
      <div class="item">Reposições pendentes: <strong>${r.reposicoes}</strong></div>

      ${financeiroHTML}

      <p>Relatório gerado em ${formatarData(dataHoje())}.</p>

      <script>
        window.onload = function() {
          window.print();
        };
      <\/script>
    </body>
    </html>
  `);

  janela.document.close();
}

// ==========================================
// PRONTUÁRIO CLÍNICO
// ==========================================

function carregarProntuarioPacientes() {
  const select = document.getElementById("prontuarioPaciente");
  if (!select) return;

  const valorAnterior = select.value;

  select.innerHTML = '<option value="">Selecione um paciente</option>';

  // Mantém também pacientes inativos na lista,
  // para permitir consultar prontuários antigos.
  pacientes.forEach(function(paciente) {
    const option = document.createElement("option");
    option.value = paciente.id;
    option.textContent = paciente.nome;
    select.appendChild(option);
  });

  if (valorAnterior && pacientes.some(p => String(p.id) === valorAnterior)) {
    select.value = valorAnterior;
  }
}

// ==========================================
// LISTA DE PRONTUÁRIOS SALVOS
// ==========================================

async function carregarListaProntuarios() {
  const tbody = document.querySelector("#prontuariosSalvosTable tbody");
  const vazio = document.getElementById("prontuariosSalvosEmpty");
  const mensagem = document.getElementById("prontuariosSalvosMensagem");

  if (!tbody || !vazio) return;

  if (mensagem) mensagem.textContent = "Carregando prontuários...";

  try {
    const { data, error } = await db
      .from("prontuarios")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    const registrosPorPaciente = new Map();

    (data || []).forEach(function(registro) {
      const chave = String(registro.paciente_id);

      if (!registrosPorPaciente.has(chave)) {
        registrosPorPaciente.set(chave, registro);
      }
    });

    prontuariosSalvos = Array.from(registrosPorPaciente.values());

    renderizarListaProntuarios();

    if (mensagem) {
      mensagem.textContent = prontuariosSalvos.length
        ? prontuariosSalvos.length + " prontuário(s) encontrado(s)."
        : "";
    }

  } catch (erro) {
    console.error("Erro ao carregar prontuários:", erro);

    if (mensagem) {
      mensagem.textContent =
        "Não foi possível carregar os prontuários: " + erro.message;
    }
  }
}

function renderizarListaProntuarios() {
  const tbody = document.querySelector("#prontuariosSalvosTable tbody");
  const vazio = document.getElementById("prontuariosSalvosEmpty");

  if (!tbody || !vazio) return;

  tbody.innerHTML = "";

  prontuariosSalvos.forEach(function(registro) {
    const paciente = pacientes.find(function(p) {
      return Number(p.id) === Number(registro.paciente_id);
    });

    const linha = document.createElement("tr");

    const nome = document.createElement("td");
    nome.textContent = paciente
      ? paciente.nome
      : "Paciente não encontrado";

    const data = document.createElement("td");
    data.textContent = registro.created_at
      ? formatarDataHora(registro.created_at)
      : "—";

    const acao = document.createElement("td");

    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "btn";
    botao.textContent = "Abrir prontuário";

    botao.addEventListener("click", function() {
      abrirProntuarioDoPaciente(registro.paciente_id);
    });

    acao.appendChild(botao);
    linha.append(nome, data, acao);
    tbody.appendChild(linha);
  });

  vazio.hidden = prontuariosSalvos.length > 0;

  if (!prontuariosSalvos.length) {
    vazio.textContent = "Nenhum prontuário salvo.";
  }
}

async function abrirProntuarioDoPaciente(pacienteId) {
  const botaoNav = document.querySelector('.nav button[data-page="prontuario"]');
  const pagina = document.getElementById("prontuario");

  document.querySelectorAll(".nav button").forEach(function(item) {
    item.classList.remove("active");
  });

  document.querySelectorAll(".page").forEach(function(item) {
    item.classList.remove("active");
  });

  if (botaoNav) botaoNav.classList.add("active");
  if (pagina) pagina.classList.add("active");

  carregarProntuarioPacientes();

  const select = document.getElementById("prontuarioPaciente");
  if (!select) return;

  select.value = String(pacienteId);

  if (!select.value) {
    alert("Não foi possível localizar esse paciente.");
    return;
  }

  await carregarProntuarioPaciente();
}

// ==========================================
// CARREGAR PRONTUÁRIO DO PACIENTE
// ==========================================

async function carregarProntuarioPaciente() {
  const select = document.getElementById("prontuarioPaciente");
  const mensagem = document.getElementById("prontuarioMensagem");
  const historico = document.getElementById("historicoProntuario");

  if (!select) return;

  const pacienteId = select.value;

  prontuarioAtual = null;
  evolucoesAtuais = [];

  if (mensagem) mensagem.textContent = "";
  if (historico) historico.innerHTML = "";

  limparCamposSOAP();

  if (!pacienteId) {
    preencherCampo("prontuarioAnamnese", "");
    preencherCampo("prontuarioAvaliacao", "");
    preencherCampo("prontuarioPlano", "");
    preencherCampo("prontuarioReavaliacao", "");
    preencherCampo("prontuarioAlta", "");

    if (historico) historico.textContent = "Selecione um paciente para visualizar o histórico.";
    return;
  }

  if (mensagem) mensagem.textContent = "Carregando prontuário...";

  try {
    const resultadoProntuario = await db
      .from("prontuarios")
      .select("*")
      .eq("paciente_id", pacienteId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (resultadoProntuario.error) throw resultadoProntuario.error;

    prontuarioAtual = resultadoProntuario.data && resultadoProntuario.data.length
      ? resultadoProntuario.data[0]
      : null;

    const resultadoEvolucoes = await db
      .from("evolucoes_clinicas")
      .select("*")
      .eq("paciente_id", pacienteId)
      .order("data_atendimento", { ascending: false });

    if (resultadoEvolucoes.error) throw resultadoEvolucoes.error;

    evolucoesAtuais = resultadoEvolucoes.data || [];

    preencherCampo("prontuarioAnamnese", prontuarioAtual?.anamnese || "");
    preencherCampo("prontuarioAvaliacao", prontuarioAtual?.avaliacao || "");
    preencherCampo("prontuarioPlano", prontuarioAtual?.plano_tratamento || "");
    preencherCampo("prontuarioReavaliacao", prontuarioAtual?.reavaliacao || "");
    preencherCampo("prontuarioAlta", prontuarioAtual?.alta || "");

    renderizarHistoricoProntuario();

    if (mensagem) {
      mensagem.textContent = prontuarioAtual
        ? "Prontuário carregado."
        : "Este paciente ainda não possui um prontuário salvo.";
    }

  } catch (erro) {
    console.error("Erro ao carregar prontuário:", erro);

    if (mensagem) {
      mensagem.textContent = "Não foi possível carregar o prontuário: " + erro.message;
    }
  }
}

function preencherCampo(id, valor) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.value = valor;
}

function obterValor(id) {
  const elemento = document.getElementById(id);
  return elemento ? elemento.value.trim() : "";
}

function limparCamposSOAP() {
  preencherCampo("prontuarioSubjetivo", "");
  preencherCampo("prontuarioObjetivo", "");
  preencherCampo("prontuarioAvaliacaoSOAP", "");
  preencherCampo("prontuarioConduta", "");
}

function renderizarHistoricoProntuario() {
  const historico = document.getElementById("historicoProntuario");
  if (!historico) return;

  historico.innerHTML = "";

  if (!evolucoesAtuais.length) {
    historico.textContent = "Nenhuma evolução clínica registrada.";
    return;
  }

  evolucoesAtuais.forEach(function(evolucao) {
    const bloco = document.createElement("div");
    bloco.className = "item";

    const titulo = document.createElement("b");
    titulo.textContent = "Evolução — " + formatarDataHora(evolucao.data_atendimento);

    bloco.appendChild(titulo);

    const campos = [
      ["Subjetivo", evolucao.subjetivo],
      ["Objetivo", evolucao.objetivo],
      ["Avaliação", evolucao.avaliacao],
      ["Plano / Conduta", evolucao.plano]
    ];

    campos.forEach(function(campo) {
      if (!campo[1]) return;

      const paragrafo = document.createElement("p");
      const rotulo = document.createElement("strong");

      rotulo.textContent = campo[0] + ": ";

      paragrafo.appendChild(rotulo);
      paragrafo.appendChild(document.createTextNode(campo[1]));
      bloco.appendChild(paragrafo);
    });

    historico.appendChild(bloco);
  });
}

// ==========================================
// SALVAR PRONTUÁRIO
// ==========================================

async function salvarProntuario() {
  const select = document.getElementById("prontuarioPaciente");
  const mensagem = document.getElementById("prontuarioMensagem");
  const botao = document.querySelector('#prontuario button[onclick="salvarProntuario()"]');

  const pacienteId = select ? select.value : "";

  if (!pacienteId) {
    alert("Selecione um paciente antes de salvar.");
    return;
  }

  const dadosProntuario = {
    paciente_id: Number(pacienteId),
    anamnese: obterValor("prontuarioAnamnese") || null,
    avaliacao: obterValor("prontuarioAvaliacao") || null,
    plano_tratamento: obterValor("prontuarioPlano") || null,
    reavaliacao: obterValor("prontuarioReavaliacao") || null,
    alta: obterValor("prontuarioAlta") || null
  };

  const dadosSOAP = {
    paciente_id: Number(pacienteId),
    subjetivo: obterValor("prontuarioSubjetivo") || null,
    objetivo: obterValor("prontuarioObjetivo") || null,
    avaliacao: obterValor("prontuarioAvaliacaoSOAP") || null,
    plano: obterValor("prontuarioConduta") || null
  };

  const temSOAP = Object.values(dadosSOAP)
    .some((valor, indice) => indice > 0 && valor !== null);

  if (botao) {
    botao.disabled = true;
    botao.textContent = "Salvando...";
  }

  if (mensagem) mensagem.textContent = "Salvando prontuário...";

  try {
    let resultadoPrincipal;

    if (prontuarioAtual && prontuarioAtual.id) {
      resultadoPrincipal = await db
        .from("prontuarios")
        .update(dadosProntuario)
        .eq("id", prontuarioAtual.id);
    } else {
      resultadoPrincipal = await db
        .from("prontuarios")
        .insert(dadosProntuario);
    }

    if (resultadoPrincipal.error) throw resultadoPrincipal.error;

    if (temSOAP) {
      const resultadoSOAP = await db
        .from("evolucoes_clinicas")
        .insert(dadosSOAP);

      if (resultadoSOAP.error) {
        throw new Error(
          "Os dados principais foram salvos, mas a evolução SOAP não foi registrada: " +
          resultadoSOAP.error.message
        );
      }

      limparCamposSOAP();
    }

    await carregarProntuarioPaciente();

    // Atualiza a lista de prontuários salvos após salvar.
    await carregarListaProntuarios();

    if (mensagem) {
      mensagem.textContent = temSOAP
        ? "Prontuário e evolução clínica salvos com sucesso."
        : "Prontuário salvo com sucesso.";
    }

    alert(temSOAP
      ? "Prontuário e evolução clínica salvos com sucesso!"
      : "Prontuário salvo com sucesso!");

  } catch (erro) {
    console.error("Erro ao salvar prontuário:", erro);

    if (mensagem) {
      mensagem.textContent = "Erro ao salvar: " + erro.message;
    }

    alert("Não foi possível salvar o prontuário.\n\n" + erro.message);

  } finally {
    if (botao) {
      botao.disabled = false;
      botao.textContent = "Salvar prontuário";
    }
  }
}

// ==========================================
// IMPRIMIR PRONTUÁRIO
// ==========================================

function imprimirProntuario() {
  const select = document.getElementById("prontuarioPaciente");
  const pacienteId = select ? select.value : "";

  if (!pacienteId) {
    alert("Selecione um paciente antes de imprimir.");
    return;
  }

  const paciente = pacientes.find(p => Number(p.id) === Number(pacienteId));

  if (!paciente) {
    alert("Paciente não encontrado.");
    return;
  }

  const campos = [
    ["Anamnese", obterValor("prontuarioAnamnese")],
    ["Avaliação", obterValor("prontuarioAvaliacao")],
    ["Plano de tratamento", obterValor("prontuarioPlano")],
    ["Reavaliação", obterValor("prontuarioReavaliacao")],
    ["Alta", obterValor("prontuarioAlta")]
  ];

  const secoes = campos.map(function(campo) {
    return `
      <section>
        <h3>${esc(campo[0])}</h3>
        <p>${esc(campo[1] || "Não preenchido").replace(/\n/g, "<br>")}</p>
      </section>
    `;
  }).join("");

  const historico = evolucoesAtuais.map(function(evolucao) {
    return `
      <section>
        <h3>Evolução — ${esc(formatarDataHora(evolucao.data_atendimento))}</h3>
        <p><strong>Subjetivo:</strong> ${esc(evolucao.subjetivo || "—").replace(/\n/g, "<br>")}</p>
        <p><strong>Objetivo:</strong> ${esc(evolucao.objetivo || "—").replace(/\n/g, "<br>")}</p>
        <p><strong>Avaliação:</strong> ${esc(evolucao.avaliacao || "—").replace(/\n/g, "<br>")}</p>
        <p><strong>Plano / Conduta:</strong> ${esc(evolucao.plano || "—").replace(/\n/g, "<br>")}</p>
      </section>
    `;
  }).join("");

  const janela = window.open("", "_blank");

  if (!janela) {
    alert("O navegador bloqueou a janela de impressão. Permita pop-ups para este site.");
    return;
  }

  janela.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>Prontuário Clínico</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          color: #222;
          margin: 35px;
          line-height: 1.5;
        }
        h1 {
          color: #004f49;
          border-bottom: 2px solid #004f49;
          padding-bottom: 10px;
        }
        h2 { margin-top: 28px; color: #004f49; }
        h3 { margin-bottom: 8px; color: #333; }
        section {
          border-bottom: 1px solid #ddd;
          padding: 10px 0;
          page-break-inside: avoid;
        }
        p {
          white-space: normal;
          overflow-wrap: anywhere;
        }
        @media print {
          body { margin: 15mm; }
        }
      </style>
    </head>
    <body>
      <h1>Prontuário Clínico</h1>
      <h2>${esc(paciente.nome)}</h2>
      <p><strong>Telefone:</strong> ${esc(paciente.telefone || "—")}</p>
      <p><strong>E-mail:</strong> ${esc(paciente.email || "—")}</p>
      <p><strong>Data de nascimento:</strong> ${esc(paciente.data_nascimento ? formatarData(paciente.data_nascimento) : "—")}</p>

      <h2>Dados clínicos</h2>
      ${secoes}

      <h2>Histórico de evoluções SOAP</h2>
      ${historico || "<p>Nenhuma evolução registrada.</p>"}

      <script>
        window.onload = function() {
          window.print();
        };
      <\/script>
    </body>
    </html>
  `);

  janela.document.close();
}

// ==========================================
// COLABORADORES
// ==========================================

async function carregarColaboradores() {
  if (!isAdmin) return;

  const tbody = document.querySelector("#colaboradoresTable tbody");
  const vazio = document.getElementById("colaboradoresEmpty");

  if (!tbody || !vazio) return;

  const { data, error } = await db
    .from("colaboradores")
    .select("*")
    .order("nome");

  if (error) {
    console.error("Erro ao carregar colaboradores:", error);
    mostrarMensagemColaborador("Não foi possível carregar os colaboradores: " + error.message);
    return;
  }

  colaboradores = data || [];
  tbody.innerHTML = "";

  colaboradores.forEach(function(colaborador) {
    const linha = document.createElement("tr");

    const nome = document.createElement("td");
    nome.textContent = colaborador.nome;

    const email = document.createElement("td");
    email.textContent = colaborador.email;

    const acesso = document.createElement("td");
    acesso.textContent = colaborador.ativo ? "Ativo" : "Desativado";

    const acao = document.createElement("td");
    const botao = document.createElement("button");

    botao.type = "button";
    botao.textContent = colaborador.ativo ? "Desativar" : "Ativar";
    botao.className = "btn";
    botao.addEventListener("click", function() {
      alterarStatusColaborador(colaborador.id, !colaborador.ativo);
    });

    acao.appendChild(botao);
    linha.append(nome, email, acesso, acao);
    tbody.appendChild(linha);
  });

  vazio.hidden = colaboradores.length > 0;
}

function mostrarMensagemColaborador(mensagem) {
  const elemento = document.getElementById("colaboradorMensagem");
  if (elemento) elemento.textContent = mensagem;
}

const botaoCadastrarColaborador = document.getElementById("cadastrarColaborador");

if (botaoCadastrarColaborador) {
  botaoCadastrarColaborador.addEventListener("click", cadastrarColaborador);
}

async function cadastrarColaborador() {
  if (!isAdmin) {
    alert("Somente o administrador pode cadastrar colaboradores.");
    return;
  }

  const nome = document.getElementById("colaboradorNome").value.trim();
  const email = document.getElementById("colaboradorEmail").value.trim().toLowerCase();
  const userId = document.getElementById("colaboradorUserId").value.trim();

  if (!nome || !email || !userId) {
    mostrarMensagemColaborador("Preencha nome, e-mail e ID do usuário.");
    return;
  }

  const formatoUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!formatoUUID.test(userId)) {
    mostrarMensagemColaborador("O ID do usuário não parece ser um UUID válido.");
    return;
  }

  if (email === EMAIL_ADMIN.toLowerCase()) {
    mostrarMensagemColaborador("Esse e-mail já pertence ao administrador.");
    return;
  }

  const botao = document.getElementById("cadastrarColaborador");
  botao.disabled = true;
  botao.textContent = "Cadastrando...";

  try {
    const { error } = await db
      .from("colaboradores")
      .insert({
        user_id: userId,
        nome: nome,
        email: email,
        ativo: true
      });

    if (error) throw error;

    document.getElementById("colaboradorNome").value = "";
    document.getElementById("colaboradorEmail").value = "";
    document.getElementById("colaboradorUserId").value = "";

    mostrarMensagemColaborador("Colaborador cadastrado e autorizado com sucesso!");

    await carregarColaboradores();

  } catch (erro) {
    console.error("Erro ao cadastrar colaborador:", erro);

    mostrarMensagemColaborador(
      "Não foi possível cadastrar. Confira se a conta já existe no Supabase e se o ID está correto. " +
      erro.message
    );

  } finally {
    botao.disabled = false;
    botao.textContent = "Cadastrar colaborador";
  }
}

async function alterarStatusColaborador(id, novoStatus) {
  if (!isAdmin) {
    alert("Somente o administrador pode alterar colaboradores.");
    return;
  }

  const acao = novoStatus ? "reativar" : "desativar";

  if (!confirm("Deseja realmente " + acao + " o acesso deste colaborador?")) {
    return;
  }

  const { error } = await db
    .from("colaboradores")
    .update({ ativo: novoStatus })
    .eq("id", id);

  if (error) {
    console.error("Erro ao alterar colaborador:", error);
    alert("Não foi possível alterar o acesso: " + error.message);
    return;
  }

  mostrarMensagemColaborador(
    novoStatus
      ? "Acesso do colaborador reativado."
      : "Acesso do colaborador desativado."
  );

  await carregarColaboradores();
}

// ==========================================
// DATAS
// ==========================================

function dataHoje() {
  const agora = new Date();

  return agora.getFullYear() + "-" +
    String(agora.getMonth() + 1).padStart(2, "0") + "-" +
    String(agora.getDate()).padStart(2, "0");
}

function formatarData(data) {
  if (!data) return "—";

  const valor = String(data).slice(0, 10);
  const partes = valor.split("-");

  if (partes.length !== 3) return valor;

  return partes[2] + "/" + partes[1] + "/" + partes[0];
}

function formatarDataHora(data) {
  if (!data) return "—";

  return new Date(data).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

// ==========================================
// CAMPOS DOS FORMULÁRIOS
// ==========================================

function campo(nome, tipo = "text", obrigatorio = false) {
  return `
    <div class="field">
      <label>${esc(nome)}</label>
      <input name="${esc(nome)}" type="${tipo}" ${obrigatorio ? "required" : ""}>
    </div>
  `;
}

function campoSelect(nome, opcoes, obrigatorio = false) {
  return `
    <div class="field">
      <label>${esc(nome)}</label>
      <select name="${esc(nome)}" ${obrigatorio ? "required" : ""}>
        <option value="">Selecione</option>
        ${opcoes.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}
      </select>
    </div>
  `;
}

function campoPessoa(modalidade) {
  const lista = modalidade === "Fisioterapia" ? pacientes : alunos;

  return `
    <div class="field full">
      <label>${modalidade === "Fisioterapia" ? "Paciente" : "Aluno"}</label>
      <select name="pessoa_id" required>
        <option value="">Selecione</option>
        ${lista.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join("")}
      </select>
    </div>
  `;
}

// ==========================================
// ABRIR FORMULÁRIOS
// ==========================================

function openForm(tipo) {
  if (tipo === "finance" && !isAdmin) {
    alert("Você não tem permissão para acessar o Financeiro.");
    return;
  }

  tipoAtual = tipo;

  const campos = document.getElementById("fields");
  const titulo = document.getElementById("formtitle");

  campos.innerHTML = "";

  if (tipo === "patient") {
    titulo.textContent = "Novo paciente de Fisioterapia";

    campos.innerHTML =
      campo("nome", "text", true) +
      campo("cpf") +
      campo("telefone", "tel") +
      campo("data_nascimento", "date") +
      campo("email", "email") +
      campo("endereco") +
      campoSelect("tipo_atendimento", ["Individual", "Domiciliar", "Outro"]) +
      `<div class="field full"><label>Observações</label><input name="observacoes"></div>`;
  }

  if (tipo === "student") {
    titulo.textContent = "Novo aluno de Pilates";

    campos.innerHTML =
      campo("nome", "text", true) +
      campo("telefone", "tel") +
      campo("email", "email") +
      campo("data_nascimento", "date") +
      campo("plano") +
      campo("turma") +
      `<div class="field full"><label>Observações</label><input name="observacoes"></div>`;
  }

  if (tipo === "appointment") {
    titulo.textContent = agendamentoEditandoId ? "Editar agendamento" : "Novo agendamento";

    campos.innerHTML =
      campoSelect("modalidade", ["Fisioterapia", "Pilates"], true) +
      `<div class="field full" id="personField">
        <label>Selecione primeiro a modalidade</label>
        <select disabled><option>Selecione a modalidade acima</option></select>
      </div>` +
      campo("data", "date", true) +
      campo("hora", "time", true) +
      campo("profissional") +
      campoSelect("status", ["Agendado", "Confirmado", "Concluído", "Cancelado"]) +
      campo("recorrencia") +
      `<div class="field full"><label>Observações</label><input name="observacoes"></div>`;

    campos.querySelector('[name="modalidade"]').addEventListener("change", function() {
      atualizarCampoPessoa(this.value);
    });
  }

  if (tipo === "finance") {
    titulo.textContent = "Novo lançamento financeiro";

    campos.innerHTML =
      campo("descricao", "text", true) +
      campoSelect("modalidade", ["Fisioterapia", "Pilates", "Geral"], true) +
      campoSelect("tipo", ["Receita", "Despesa"], true) +
      campo("valor", "number", true) +
      campo("data_lancamento", "date") +
      campo("vencimento", "date") +
      campoSelect("status", ["Pendente", "Pago", "Atrasado", "Cancelado"]);
  }

  if (tipo === "attendance_fisio") {
    titulo.textContent = "Frequência da Fisioterapia";

    campos.innerHTML =
      campoPessoa("Fisioterapia") +
      campo("data_atendimento", "date", true) +
      campoSelect("status", ["Presente", "Falta", "Falta justificada"], true) +
      `<div class="field full"><label>Observações</label><input name="observacoes"></div>`;

    campos.querySelector('[name="data_atendimento"]').value = dataHoje();
  }

  if (tipo === "attendance_pilates") {
    titulo.textContent = "Frequência do Pilates";

    campos.innerHTML =
      campoPessoa("Pilates") +
      campo("data_atendimento", "date", true) +
      campoSelect("status", [
        "Presente",
        "Falta",
        "Falta justificada",
        "Reposição pendente",
        "Reposição realizada"
      ], true) +
      `<div class="field full"><label>Observações</label><input name="observacoes"></div>`;

    campos.querySelector('[name="data_atendimento"]').value = dataHoje();
  }

  document.getElementById("formback").classList.add("show");
}

function closeForm() {
  document.getElementById("formback").classList.remove("show");
  document.getElementById("theform").reset();

  tipoAtual = "";
  agendamentoEditandoId = null;
}

// ==========================================
// SALVAR FORMULÁRIOS
// ==========================================

document.getElementById("theform").addEventListener("submit", salvarFormulario);

async function salvarFormulario(event) {
  event.preventDefault();

  if (tipoAtual === "finance" && !isAdmin) {
    alert("Você não tem permissão para registrar lançamentos financeiros.");
    closeForm();
    return;
  }

  const dados = Object.fromEntries(new FormData(event.target).entries());
  const botao = event.target.querySelector('button[type="submit"]');

  botao.disabled = true;
  botao.textContent = "Salvando...";

  try {
    let resultado;

    if (tipoAtual === "patient") {
      resultado = await db.from("pacientes_fisioterapia").insert({
        nome: dados.nome,
        cpf: dados.cpf || null,
        telefone: dados.telefone || null,
        data_nascimento: dados.data_nascimento || null,
        email: dados.email || null,
        endereco: dados.endereco || null,
        tipo_atendimento: dados.tipo_atendimento || null,
        observacoes: dados.observacoes || null,
        ativo: true
      });
    }

    if (tipoAtual === "student") {
      resultado = await db.from("alunos_pilates").insert({
        nome: dados.nome,
        telefone: dados.telefone || null,
        email: dados.email || null,
        data_nascimento: dados.data_nascimento || null,
        plano: dados.plano || null,
        turma: dados.turma || null,
        observacoes: dados.observacoes || null,
        ativo: true
      });
    }

    if (tipoAtual === "appointment") {
      if (!dados.modalidade || !dados.pessoa_id || !dados.data || !dados.hora) {
        throw new Error("Preencha modalidade, pessoa, data e horário.");
      }

      const dataHora = new Date(dados.data + "T" + dados.hora + ":00").toISOString();

      const registro = {
        modalidade: dados.modalidade,
        paciente_id: dados.modalidade === "Fisioterapia" ? Number(dados.pessoa_id) : null,
        aluno_id: dados.modalidade === "Pilates" ? Number(dados.pessoa_id) : null,
        data_hora: dataHora,
        profissional: dados.profissional || null,
        recorrencia: dados.recorrencia || null,
        observacoes: dados.observacoes || null,
        status: dados.status || "Agendado"
      };

      if (agendamentoEditandoId !== null) {
        resultado = await db.from("agendamentos")
          .update(registro)
          .eq("id", agendamentoEditandoId);
      } else {
        resultado = await db.from("agendamentos").insert(registro);
      }
    }

    if (tipoAtual === "finance") {
      resultado = await db.from("lancamentos_financeiros").insert({
        descricao: dados.descricao,
        modalidade: dados.modalidade,
        tipo: dados.tipo,
        valor: Number(dados.valor),
        data_lancamento: dados.data_lancamento || null,
        vencimento: dados.vencimento || null,
        status: dados.status || "Pendente"
      });
    }

    if (tipoAtual === "attendance_fisio") {
      resultado = await db.from("controle_presencas").insert({
        modalidade: "Fisioterapia",
        paciente_id: Number(dados.pessoa_id),
        aluno_id: null,
        data_atendimento: dados.data_atendimento,
        status: dados.status,
        observacoes: dados.observacoes || null
      });
    }

    if (tipoAtual === "attendance_pilates") {
      resultado = await db.from("controle_presencas").insert({
        modalidade: "Pilates",
        paciente_id: null,
        aluno_id: Number(dados.pessoa_id),
        data_atendimento: dados.data_atendimento,
        status: dados.status,
        observacoes: dados.observacoes || null
      });
    }

    if (resultado && resultado.error) throw resultado.error;

    alert(tipoAtual === "appointment" && agendamentoEditandoId !== null
      ? "Agendamento atualizado com sucesso!"
      : "Registro salvo com sucesso!");

    closeForm();
    await carregarTudo();

  } catch (erro) {
    console.error("Erro ao salvar:", erro);

    alert(
      "Não foi possível salvar o registro.\n\n" +
      (erro.message || "Verifique os campos e as permissões.")
    );

  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar";
  }
}

// ==========================================
// PESQUISA
// ==========================================

function filterTable(input, tabelaId) {
  const busca = input.value.toLowerCase();
  const linhas = document.querySelectorAll("#" + tabelaId + " tbody tr");

  linhas.forEach(function(linha) {
    linha.style.display = linha.textContent.toLowerCase().includes(busca) ? "" : "none";
  });
}

// ==========================================
// UTILITÁRIOS
// ==========================================

function esc(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, function(caractere) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[caractere];
  });
}

function mostrarErro(mensagem, erro) {
  console.error(mensagem, erro);
  alert(mensagem + "\nConfira sua conexão e as permissões do banco.");
}

// ==========================================
// INICIAR
// ==========================================

verificarLogin();