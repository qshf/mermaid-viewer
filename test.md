# 第 7 章 时序差分方法（Temporal-Difference Methods）- 7.1-7.2

> 原书 p136-146 · 学习日期 2026-06-12 · 当前涵盖 7.1-7.2

## 本章在全书的位置（先读这段）

第 5 章的 Monte Carlo methods 蒙特卡洛方法已经把 model-free 无模型学习带了出来：不知道环境模型也没关系，只要能采样，就可以用样本回报 $G_t$ 估计价值。

第 6 章的 stochastic approximation 随机近似又补上了数学语言：当目标量是某个方程的根，或者某个期望条件定义的值，我们可以用带噪声的样本一步步逼近它。

第 7 章把这两条线合在一起，进入 temporal-difference learning 时序差分学习：

> TD 的核心想法：不等完整 episode 结束，也不等完整回报 $G_t$ 出来；每看到一步经验 $(s_t,r_{t+1},s_{t+1})$，就用“一步奖励 + 下个状态的当前价值估计”来修正当前状态的价值。

这比 MC 更在线，也比第 4 章的动态规划更现实：它不需要已知 $p(s'|s,a)$ 和 $p(r|s,a)$，只需要经验样本。

---

## 7.1 TD learning of state values（状态值的 TD 学习）

**要解决的问题**：给定一个 policy 策略 $\pi$，我们想在不知道环境模型的情况下，仅靠按 $\pi$ 生成的经验样本，在线估计每个 state value 状态值 $v_\pi(s)$。

本节的 TD learning 特指最经典的一步状态值估计算法。广义上，本章的 Sarsa、$n$-step Sarsa、Q-learning 都属于 TD learning；但 7.1 先讲最基础的 state-value prediction 状态值预测。

### 1. TD 状态值更新算法

假设经验轨迹来自策略 $\pi$：

$$
(s_0,r_1,s_1,\ldots,s_t,r_{t+1},s_{t+1},\ldots).
$$

TD 对刚访问的状态 $s_t$ 做更新：

$$
v _ {t + 1} \left(s _ {t}\right)
=
v _ {t} \left(s _ {t}\right)
- \alpha_ {t} \left(s _ {t}\right)
\left[
v _ {t} \left(s _ {t}\right)
-
\left(r _ {t + 1} + \gamma v _ {t} \left(s _ {t + 1}\right)\right)
\right]. \tag {7.1}
$$

没有访问到的状态保持不变：

$$
v _ {t + 1} (s) = v _ {t} (s), \quad \text{for all } s \neq s _ {t}. \tag {7.2}
$$

读法：在时刻 $t$，我们只更新当前刚看到的状态 $s_t$；其他状态的估计值不动。

把式 (7.1) 改写成更直观的“朝目标移动”形式：

$$
v_{t+1}(s_t)
=
v_t(s_t)
+\alpha_t(s_t)
\left[
\underbrace{r_{t+1}+\gamma v_t(s_{t+1})}_{\text{TD target 目标}}
-
\underbrace{v_t(s_t)}_{\text{当前估计}}
\right].
$$

读法：新估计 = 旧估计 + 步长 $\times$“目标值和旧估计的差”。

这里的目标值不是完整回报 $G_t$，而是：

$$
\bar v_t \doteq r_{t+1}+\gamma v_t(s_{t+1}).
$$

这就是 one-step TD target 一步 TD 目标。

⚠️ **式 (7.2) 虽然常被省略，但数学上不能忘。** TD 每次只改一个被访问状态；如果你以为所有 $s$ 都同步更新，就会把它误读成第 4 章的动态规划 backup。

### 2. 为什么这个算法来自 Bellman equation

状态值定义是：

$$
v _ {\pi} (s)
=
\mathbb {E} \left[
R _ {t + 1} + \gamma G _ {t + 1}
\mid S _ {t} = s
\right], \quad s \in \mathcal {S}. \tag {7.3}
$$

由于从 $S_{t+1}$ 开始的未来回报期望就是 $v_\pi(S_{t+1})$，所以它可以写成 Bellman expectation equation 贝尔曼期望方程：

$$
v _ {\pi} (s)
=
\mathbb {E} \left[
R _ {t + 1}
+ \gamma v _ {\pi} \left(S _ {t + 1}\right)
\mid S _ {t} = s
\right], \quad s \in \mathcal {S}. \tag {7.4}
$$

拆开读：

$$
\underbrace{v_\pi(s)}_{\text{当前状态真价值}}
=
\mathbb E\left[
\underbrace{R_{t+1}}_{\text{下一步奖励}}
+
\gamma
\underbrace{v_\pi(S_{t+1})}_{\text{下个状态真价值}}
\mid S_t=s
\right].
$$

如果模型已知，我们可以像第 2-4 章一样直接算这个期望。现在模型未知，所以无法直接算右边的期望；但我们能采到一个样本：

$$
r_{t+1},\quad s_{t+1}.
$$

于是用样本量：

$$
r_{t+1}+\gamma v_t(s_{t+1})
$$

去近似期望里的：

$$
R_{t+1}+\gamma v_\pi(S_{t+1}).
$$

这一步就是 TD 的灵魂：用一次真实转移样本，加上当前对下个状态价值的估计，组成一个带噪声的 Bellman target。

### 3. Box 7.1：TD 是 Robbins-Monro 的具体化

第 6 章 Robbins-Monro algorithm 的形状是：要求解

$$
g(w^*)=0,
$$

但只能看到带噪声的 $\tilde g(w)$，于是迭代：

$$
w_{k+1}=w_k-\alpha_k\tilde g(w_k).
$$

现在 Bellman equation 也可以写成“求根问题”。对当前状态 $s_t$，定义：

$$
g (v _ {\pi} (s _ {t}))
\doteq
v _ {\pi} (s _ {t})
-
\mathbb {E} \big [
R _ {t + 1}
+ \gamma v _ {\pi} (S _ {t + 1})
\mid S _ {t} = s _ {t}
\big ].
$$

Bellman equation 成立就等价于：

$$
g(v_\pi(s_t))=0.
$$

但我们不知道这个期望，只能用样本构造 noisy observation 带噪观测：

$$
\tilde {g} \left(v _ {\pi} \left(s _ {t}\right)\right)
=
v _ {\pi} \left(s _ {t}\right)
-
\left[
r _ {t + 1}
+ \gamma v _ {\pi} \left(s _ {t + 1}\right)
\right].
$$

把它看成“真函数 + 噪声”：

$$
\tilde g
=
\underbrace{
v_\pi(s_t)
-
\mathbb E[
R_{t+1}+\gamma v_\pi(S_{t+1})
\mid S_t=s_t]
}_{g(v_\pi(s_t))}
+
\underbrace{
\mathbb E[
R_{t+1}+\gamma v_\pi(S_{t+1})
\mid S_t=s_t]
-
[r_{t+1}+\gamma v_\pi(s_{t+1})]
}_{\eta}.
$$

读法：$\tilde g$ 是用单个样本替代期望后得到的随机版本；$\eta$ 就是这一次采样带来的噪声。

按 Robbins-Monro 更新：

$$
v _ {t + 1} (s _ {t})
=
v _ {t} (s _ {t})
-
\alpha_ {t} (s _ {t})
\left(
v _ {t} (s _ {t})
-
\left[
r _ {t + 1}
+ \gamma v _ {\pi} \left(s _ {t + 1}\right)
\right]
\right). \tag {7.5}
$$

式 (7.5) 里还有一个理想量 $v_\pi(s_{t+1})$。真正的 TD 算法把它换成当前估计 $v_t(s_{t+1})$：

$$
v_\pi(s_{t+1})
\quad\leadsto\quad
v_t(s_{t+1}).
$$

于是得到式 (7.1)。

⚠️ **这里有一个很关键的“大胆替换”。** Robbins-Monro 推导中右边本来用了真值 $v_\pi(s_{t+1})$；TD 实际算法用估计值 $v_t(s_{t+1})$。这叫 bootstrapping 自举：用当前估计去更新当前估计。这个替换是否仍然收敛，就是后面 Theorem 7.1 要回答的问题。

### 4. TD target 和 TD error

原书把式 (7.1) 标成：

$$
\underbrace {v _ {t + 1} \left(s _ {t}\right)} _ {\text {new estimate}}
=
\underbrace {v _ {t} \left(s _ {t}\right)} _ {\text {current estimate}}
- \alpha_ {t} \left(s _ {t}\right)
\left[
\overbrace {
v _ {t} \left(s _ {t}\right)
-
\left(
\underbrace {
r _ {t + 1}
+ \gamma v _ {t} \left(s _ {t + 1}\right)
} _ {\text {TD target } \bar {v} _ {t}}
\right)
} ^ {\text {TD error } \delta_ {t}}
\right]. \tag {7.6}
$$

TD target 定义为：

$$
\bar {v} _ {t} \doteq r _ {t + 1} + \gamma v _ {t} (s _ {t + 1}).
$$

TD error 时序差分误差定义为：

$$
\delta_ {t}
\doteq
v_t(s_t)-\bar v_t
=
v _ {t} (s _ {t})
-
\left(
r _ {t + 1}
+ \gamma v _ {t} (s _ {t + 1})
\right).
$$

很多教材把 TD error 写成相反号：

$$
\delta_t^{\text{common}}
=
r_{t+1}+\gamma v_t(s_{t+1})-v_t(s_t).
$$

本书这里采用的是“当前估计 - TD target”的符号，所以更新式写成减去 $\alpha_t\delta_t$。两种写法等价，关键是别混符号。

读法：如果 $v_t(s_t)$ 比 TD target 大，说明当前估计偏高，更新会降低它；如果 $v_t(s_t)$ 比 TD target 小，更新会提高它。

### 5. 为什么 $\bar v_t$ 叫 target

从式 (7.6) 出发：

$$
v_{t+1}(s_t)
=
v_t(s_t)-\alpha_t(s_t)[v_t(s_t)-\bar v_t].
$$

两边减去 $\bar v_t$：

$$
v _ {t + 1} (s _ {t}) - \bar {v} _ {t}
=
\left[
v _ {t} (s _ {t}) - \bar {v} _ {t}
\right]
-
\alpha_ {t} (s _ {t})
\left[
v _ {t} (s _ {t}) - \bar {v} _ {t}
\right].
$$

提公因子：

$$
v _ {t + 1} (s _ {t}) - \bar {v} _ {t}
=
\left[
1-\alpha_t(s_t)
\right]
\left[
v _ {t} (s _ {t}) - \bar {v} _ {t}
\right].
$$

取绝对值：

$$
\left|
v _ {t + 1} (s _ {t}) - \bar {v} _ {t}
\right|
=
\left|
1-\alpha_t(s_t)
\right|
\left|
v _ {t} (s _ {t}) - \bar {v} _ {t}
\right|.
$$

当 $0<\alpha_t(s_t)<1$ 时：

$$
\left|
v _ {t + 1} (s _ {t}) - \bar {v} _ {t}
\right|
<
\left|
v _ {t} (s _ {t}) - \bar {v} _ {t}
\right|.
$$

读法：更新后，$v(s_t)$ 离 $\bar v_t$ 更近了。所以 $\bar v_t$ 确实是算法在这一步想靠近的 target 目标。

### 6. 一个两状态小例子

设只有两个状态 $A,B$，折扣因子：

$$
\gamma=0.9.
$$

当前估计为：

$$
v_0(A)=0,\qquad v_0(B)=2.
$$

学习率：

$$
\alpha=0.5.
$$

现在采到一条转移：

$$
s_t=A,\qquad r_{t+1}=1,\qquad s_{t+1}=B.
$$

TD target 是：

$$
\bar v_t
=
r_{t+1}+\gamma v_t(B)
=
1+0.9\times2
=
2.8.
$$

本书符号下的 TD error 是：

$$
\delta_t
=
v_t(A)-\bar v_t
=
0-2.8
=
-2.8.
$$

更新 $A$：

$$
v_{t+1}(A)
=
v_t(A)-\alpha\delta_t
=
0-0.5\times(-2.8)
=
1.4.
$$

$B$ 没被访问，所以：

$$
v_{t+1}(B)=v_t(B)=2.
$$

| 步骤 | 访问状态 | 奖励 | 下个状态 | TD target $\bar v_t$ | 更新前 $v(A)$ | 更新后 $v(A)$ | $v(B)$ |
|---:|---|---:|---|---:|---:|---:|---:|
| 0 | A | 1 | B | 2.8 | 0 | 1.4 | 2 |

这个小例子能看出 TD 和 MC 的差别：TD 没有等整条轨迹结束，也没有真的看到从 $A$ 出发的完整回报；它只看一步奖励 $1$，再借用当前对 $B$ 的估计 $2$，就立刻把 $A$ 往 $2.8$ 的方向推了一半。

### 7. TD error 的两层含义

第一层，temporal-difference 时序差分：它比较的是两个时间步之间的估计关系：

$$
v_t(s_t)
\quad\text{vs.}\quad
r_{t+1}+\gamma v_t(s_{t+1}).
$$

前者是“现在对当前状态的估计”，后者是“看到下一步后，对当前状态应有价值的一步估计”。

第二层，估计误差：如果 $v_t=v_\pi$ 已经完全准确，那么 TD error 的条件期望为 0：

$$
\begin{aligned}
\mathbb {E} [ \delta_ {t} \mid S _ {t} = s _ {t} ]
&=
\mathbb {E} \big [
v _ {\pi} (S _ {t})
-
(R _ {t + 1} + \gamma v _ {\pi} (S _ {t + 1}))
\mid S _ {t} = s _ {t}
\big ] \\
&=
v _ {\pi} \left(s _ {t}\right)
-
\mathbb {E} \left[
R _ {t + 1}
+ \gamma v _ {\pi} \left(S _ {t + 1}\right)
\mid S _ {t} = s _ {t}
\right] \\
&=0.
\end{aligned}
$$

最后一步正是 Bellman expectation equation。

所以 TD error 不只是“相邻两步不一致”，更重要的是：它告诉我们当前估计距离 Bellman equation 的固定点还有多远。样本里的新信息 innovation 创新，就是通过 TD error 进入更新的。

### 8. TD 和 MC 的核心区别

| 维度 | TD learning | MC learning |
|---|---|---|
| 更新时机 | online 在线，每来一步样本就能更新 | offline 离线，通常要等 episode 完整结束 |
| 任务类型 | 可处理 episodic 和 continuing tasks | 主要处理有限 episode 任务 |
| 是否自举 | bootstrapping 自举，用 $v_t(s_{t+1})$ 更新 $v_t(s_t)$ | non-bootstrapping 非自举，直接用真实采样回报 |
| 初始值 | 需要初始猜测，因为更新依赖当前估计 | 不那么依赖初始价值估计 |
| 方差 | 通常较低，因为只用一步随机量 | 通常较高，因为完整回报包含很多随机量 |
| 偏差 | 可能有 bootstrapping bias 自举偏差 | 回报样本本身更直接，但方差大 |

一句话记忆：

$$
\text{MC：等完整回报，用真实长样本。}
$$

$$
\text{TD：不等结束，用一步样本 + 当前估计。}
$$

⚠️ **不要说 TD 一定比 MC 好。** TD 的优势是在线、方差低、能处理 continuing tasks；代价是它用了自举估计，早期如果 $v_t$ 很差，target 也会被带偏。

### 9. Theorem 7.1：TD 收敛定理

原书定理说：给定策略 $\pi$，使用式 (7.1) 的 TD 算法，如果对每个状态 $s\in S$ 都有

$$
\sum_t \alpha_t(s)=\infty,
\qquad
\sum_t \alpha_t^2(s)<\infty,
$$

那么：

$$
v_t(s)\to v_\pi(s)
\quad\text{almost surely as }t\to\infty,
\quad \forall s\in S.
$$

读法：只要每个状态被足够多次访问，且学习率满足第 6 章 Robbins-Monro/Dvoretzky 风格的条件，TD 的状态值估计会以几乎必然收敛的意义逼近真值。

这两个步长条件的直觉是：

$$
\sum_t\alpha_t(s)=\infty
$$

表示总学习量不能太少，否则还没走到答案附近，步长就没了。

$$
\sum_t\alpha_t^2(s)<\infty
$$

表示噪声影响要能被逐渐压下去，否则随机波动会一直累积。

一个典型例子是：

$$
\alpha_t(s)=\frac{1}{N_t(s)},
$$

其中 $N_t(s)$ 是状态 $s$ 到时刻 $t$ 被访问的次数。

⚠️ **这些条件必须对每个状态成立。** 因为只有被访问时 $\alpha_t(s)>0$；没访问时可以看成 $\alpha_t(s)=0$。如果某个状态几乎不被访问，那么它的价值不可能靠样本学准。

实践中常用 小的常数学习率 $\alpha$。这时严格的

$$
\sum_t\alpha_t^2(s)<\infty
$$

不成立，所以不会得到同样的 almost sure convergence 几乎必然收敛结论；但常数步长适合非平稳问题或策略持续变化的问题，后面 Sarsa 里会更自然。

为什么常数学习率不满足这个条件？假设某个状态 $s$ 被反复访问，而且每次访问都用同一个常数步长：

$$
\alpha_t(s)=0.1.
$$

那么平方后仍然是常数：

$$
\alpha_t^2(s)=0.01.
$$

把它从 $t=1$ 一直加到无穷：

$$
\sum_{t=1}^{\infty}\alpha_t^2(s)
=
0.01+0.01+0.01+\cdots
=
\infty.
$$

所以它不可能小于无穷，也就是不满足

$$
\sum_t\alpha_t^2(s)<\infty.
$$

对比一下递减步长：

$$
\alpha_t(s)=\frac{1}{t}.
$$

这时：

$$
\sum_{t=1}^{\infty}\alpha_t(s)
=
1+\frac12+\frac13+\cdots
=
\infty,
$$

但：

$$
\sum_{t=1}^{\infty}\alpha_t^2(s)
=
1+\frac14+\frac19+\cdots
<\infty.
$$

这正好满足随机近似喜欢的两个条件：第一条保证还会一直学习，第二条保证噪声的累计影响会被压住。

直觉上，常数学习率像是“永远保持同样敏感”：新样本来了，总会用固定幅度修正，所以最后会在真值附近持续抖动。递减学习率像是“越到后面越稳”：早期大胆学，后期小心修正，因此更适合证明几乎必然收敛到一个固定真值。

### 10. Box 7.2：收敛证明的骨架

证明的目的不是重新发明一个新定理，而是把 TD 更新整理成第 6 章 Theorem 6.3 能处理的 stochastic process 随机过程。

先别急着看公式。Box 7.2 其实只有三步：

1. **把“价值估计”改写成“估计误差”。** 不直接看 $v_t(s)$，而是看它离真值还有多远：

$$
\Delta_t(s)=v_t(s)-v_\pi(s).
$$

如果能证明 $\Delta_t(s)\to0$，那就等于证明 $v_t(s)\to v_\pi(s)$。

2. **把 TD 更新改写成误差递推。** 也就是把

$$
v_{t+1}(s)=\cdots
$$

改造成

$$
\Delta_{t+1}(s)
=
(1-\alpha_t(s))\Delta_t(s)
+
\alpha_t(s)\eta_t(s).
$$

这句话的白话读法是：下一步误差 = 旧误差留下大部分 + 这一步随机样本带来的扰动。

3. **证明这个扰动总体上会把误差压小。** $\eta_t(s)$ 单次可能正、可能负、可能很吵；但取条件期望后，它的大小最多是

$$
\gamma\|\Delta_t\|_\infty.
$$

因为 $\gamma<1$，所以平均方向是收缩的。再配合学习率条件和有界方差，就能调用第 6 章的收敛定理。

所以这段证明的主线不是“算出一个新算法”，而是：

$$
\text{TD 更新}
\quad\Longrightarrow\quad
\text{误差递推}
\quad\Longrightarrow\quad
\text{套用随机近似收敛定理}.
$$

对任意状态 $s$，定义估计误差：

$$
\Delta_t(s)\doteq v_t(s)-v_\pi(s).
$$

这里有两个很容易混的符号：

| 符号 | 含义 | 是否随机/随时间变 |
|---|---|---|
| $s$ | 证明里“任意挑出来检查”的一个状态 | 先固定住，用来分析这一格的误差 |
| $s_t$ | 第 $t$ 步轨迹里实际访问到的状态 $S_t$ 的样本值 | 随时间和采样轨迹变化 |

所以证明的问法是：**我任意拿一个状态 $s$ 来看，在第 $t$ 步它是不是刚好等于实际访问状态 $s_t$？**

- 如果 $s=s_t$，说明这个被检查的状态正好被访问到了，TD 会更新它；
- 如果 $s\neq s_t$，说明这个被检查的状态这一步没被访问，TD 不更新它。

为什么要这么绕？因为收敛定理要证明的是所有状态的误差向量都收敛：

$$
\Delta_t
=
\big(\Delta_t(s_1),\Delta_t(s_2),\ldots\big),
$$

不是只证明当前访问到的那个 $s_t$。所以要对任意 $s$ 都写出它在这一步的变化。

如果 $s=s_t$，由 TD 更新：

$$
v _ {t + 1} (s)
=
v _ {t} (s)
-
\alpha_ {t} (s)
\Big (
v _ {t} (s)
-
(r _ {t + 1} + \gamma v _ {t} (s _ {t + 1}))
\Big ).
$$

这行可以等价读成：

$$
\text{当我检查的这个状态 }s\text{ 恰好就是 }s_t\text{ 时，它的更新式就是 TD 更新式。}
$$

所以它不是把 $s$ 和 $s_t$ 写乱了，而是在说一个带条件的分段规则：

$$
v_{t+1}(s)=
\begin{cases}
v_t(s)-\alpha_t(s)\left[v_t(s)-(r_{t+1}+\gamma v_t(s_{t+1}))\right],
& s=s_t,\\
v_t(s),
& s\neq s_t.
\end{cases}
$$

如果只看访问到的那个状态，当然也可以写成：

$$
v_{t+1}(s_t)
=
v_t(s_t)
-
\alpha_t(s_t)
\left[
v_t(s_t)
-
(r_{t+1}+\gamma v_t(s_{t+1}))
\right].
$$

但证明要同时描述所有状态 $s$ 的误差变化，所以原书保留 $s$，再在右边标注条件 $s=s_t$。

两边减去 $v_\pi(s)$：

$$
\Delta_ {t + 1} (s)
=
(1-\alpha_t(s))\Delta_t(s)
+
\alpha_t(s)
\underbrace{
\left[
r_{t+1}+\gamma v_t(s_{t+1})-v_\pi(s)
\right]
}_{\eta_t(s)}.
$$

如果 $s\neq s_t$，价值不更新；这也可以写成同样形式，只是 $\alpha_t(s)=0$。

这里的 $\alpha_t(s)=0$ 是一个“有效学习率”的记号约定：第 $t$ 步没有访问状态 $s$，所以这一步对 $s$ 的更新幅度就是 0。它不是说我们给每个没访问状态真的手动设置了一个超参数，而是为了把“访问时更新、不访问时不更新”写成同一个公式。

具体看，如果统一公式是：

$$
v_{t+1}(s)
=
v_t(s)
-
\alpha_t(s)
\left[
v_t(s)
-
(r_{t+1}+\gamma v_t(s_{t+1}))
\right],
$$

当 $s\neq s_t$ 时，令这一步的有效步长为：

$$
\alpha_t(s)=0,
$$

代进去：

$$
v_{t+1}(s)
=
v_t(s)
-
0\cdot
\left[
v_t(s)
-
(r_{t+1}+\gamma v_t(s_{t+1}))
\right]
=
v_t(s).
$$

这就和原来的“不访问则不更新”完全一样。

可以把它想成：

$$
\alpha_t(s)
=
\begin{cases}
\text{正常学习率}, & s=s_t,\\
0, & s\neq s_t.
\end{cases}
$$

这样写的好处是，后面证明收敛时不必每一行都分两种情况，可以统一写成一个误差递推式。

因此统一得到：

$$
\Delta_ {t + 1} (s)
=
(1-\alpha_t(s))\Delta_t(s)
+
\alpha_t(s)\eta_t(s).
$$

这正是第 6 章随机近似收敛定理要的形状：

$$
\text{下一步误差}
=
\text{旧误差保留一部分}
+
\text{步长}\times\text{噪声/扰动项}.
$$

接下来要验证 Theorem 6.3 的三个条件。

**条件 1：学习率条件。**

这就是 Theorem 7.1 直接假设的：

$$
\sum_t \alpha_t(s)=\infty,
\qquad
\sum_t \alpha_t^2(s)<\infty.
$$

**条件 2：平均扰动是压缩的。**

要证明：

$$
\left\|
\mathbb E[\eta_t(s)\mid\mathcal H_t]
\right\|_\infty
\le
\gamma
\|\Delta_t\|_\infty.
$$

当 $s=s_t$ 时：

$$
\eta_t(s)
=
r_{t+1}+\gamma v_t(s_{t+1})-v_\pi(s_t).
$$

对给定 $s_t$ 取期望：

$$
\mathbb E[\eta_t(s)]
=
\mathbb E[
r_{t+1}+\gamma v_t(s_{t+1})
\mid s_t]
-
v_\pi(s_t).
$$

用 Bellman equation：

$$
v_\pi(s_t)
=
\mathbb E[
r_{t+1}+\gamma v_\pi(s_{t+1})
\mid s_t],
$$

两式相减：

$$
\mathbb E[\eta_t(s)]
=
\gamma
\mathbb E[
v_t(s_{t+1})-v_\pi(s_{t+1})
\mid s_t].
$$

展开成转移概率：

$$
\mathbb E[\eta_t(s)]
=
\gamma
\sum_{s'\in\mathcal S}
p(s'|s_t)
\left[
v_t(s')-v_\pi(s')
\right].
$$

取绝对值并放大到最大误差：

$$
\begin{aligned}
\left|
\mathbb E[\eta_t(s)]
\right|
&\le
\gamma
\sum_{s'\in\mathcal S}
p(s'|s_t)
\max_{s'\in\mathcal S}
\left|
v_t(s')-v_\pi(s')
\right| \\
&=
\gamma
\|\Delta_t\|_\infty.
\end{aligned}
$$

关键就是 $\gamma<1$，它让 Bellman 结构具有 contraction 压缩性。

**条件 3：扰动方差有界。**

当 $s=s_t$ 时：

$$
\eta_t(s)
=
r_{t+1}+\gamma v_t(s_{t+1})-v_\pi(s_t).
$$

如果奖励有界，状态数有限，价值估计也在合理条件下有界，那么这个随机扰动的方差可以被控制。当 $s\neq s_t$ 时，$\eta_t(s)=0$，方差更显然为 0。

于是第 6 章定理可用，得到 TD 收敛。

#### 一个最小例子：看懂 $\Delta$ 和 $\eta$ 在干嘛

还是用两个状态 $A,B$。假设真值是：

$$
v_\pi(A)=10,\qquad v_\pi(B)=4.
$$

当前估计是：

$$
v_t(A)=7,\qquad v_t(B)=6.
$$

那么误差是：

$$
\Delta_t(A)=v_t(A)-v_\pi(A)=7-10=-3,
$$

$$
\Delta_t(B)=v_t(B)-v_\pi(B)=6-4=2.
$$

这说明：$A$ 被低估了 3，$B$ 被高估了 2。

现在第 $t$ 步实际访问到：

$$
s_t=A,\qquad r_{t+1}=1,\qquad s_{t+1}=B,\qquad \gamma=0.9,\qquad \alpha=0.5.
$$

TD 更新 $A$：

$$
\bar v_t
=
1+0.9v_t(B)
=
1+0.9\times6
=
6.4.
$$

$$
v_{t+1}(A)
=
7+0.5(6.4-7)
=
6.7.
$$

所以新的误差是：

$$
\Delta_{t+1}(A)
=
v_{t+1}(A)-v_\pi(A)
=
6.7-10
=
-3.3.
$$

这一次样本反而让 $A$ 的误差从 $-3$ 变成 $-3.3$，更差了一点。为什么收敛证明还成立？因为 TD 不要求每一个样本都让误差变小；它只要求在期望意义上，Bellman 结构会把误差按 $\gamma<1$ 的比例压缩。单次样本会抖，但长期平均方向是对的。

这里的扰动项是：

$$
\eta_t(A)
=
r_{t+1}+\gamma v_t(B)-v_\pi(A)
=
1+0.9\times6-10
=
-3.6.
$$

误差递推给出：

$$
\Delta_{t+1}(A)
=
(1-\alpha)\Delta_t(A)+\alpha\eta_t(A)
=
0.5\times(-3)+0.5\times(-3.6)
=
-3.3.
$$

和直接算出来一样。

这个例子说明 Box 7.2 的公式不是额外发明了什么东西，只是把 TD 更新从“价值的变化”翻译成“误差的变化”。这样一翻译，第 6 章的随机近似定理就能接上。

### 11. 本节闭环

7.1 的核心是把三件事接起来：

| 来源 | 在 7.1 中变成什么 |
|---|---|
| 第 2 章 Bellman expectation equation | TD 要求解的方程 |
| 第 5 章 model-free sampling | 用样本 $(s_t,r_{t+1},s_{t+1})$ 替代环境模型 |
| 第 6 章 stochastic approximation | 解释 TD 为什么是“带噪声求 Bellman 方程的根” |

这一节只做 policy evaluation 策略评估：给定 $\pi$，估计 $v_\pi$。它还不能直接求最优策略。下一节 7.2 会转向 action value 动作值，并引入 Sarsa；一旦学的是 $q_\pi(s,a)$，就可以接上 policy improvement 策略改进，从而开始学习更好的策略。

---

## 7.2 TD learning of action values: Sarsa（动作值的 TD 学习：Sarsa）

**要解决的问题**：7.1 的 TD 只能估计 state value 状态值 $v_\pi(s)$；如果我们想边学习边改进策略，就更需要直接估计 action value 动作值 $q_\pi(s,a)$，因为有了每个动作的价值，才能在状态 $s$ 下判断“哪个动作更值得选”。

这一节的主角是 Sarsa。它可以先作为 policy evaluation 策略评估算法：给定一个策略 $\pi$，估计 $q_\pi(s,a)$；也可以和 $\epsilon$-greedy policy improvement 策略改进合在一起，用来学习更好的策略。

### 1. 从 TD 到 Sarsa：把 $v(s)$ 换成 $q(s,a)$

7.1 的 TD 状态值更新是：

$$
v_{t+1}(s_t)
=
v_t(s_t)
+\alpha_t(s_t)
\left[
r_{t+1}+\gamma v_t(s_{t+1})-v_t(s_t)
\right].
$$

Sarsa 做的事情非常像，只是把“当前状态”换成“当前状态-动作对”：

$$
q _ {t + 1} \left(s _ {t}, a _ {t}\right)
=
q _ {t} \left(s _ {t}, a _ {t}\right)
- \alpha_ {t} \left(s _ {t}, a _ {t}\right)
\left[
q _ {t} \left(s _ {t}, a _ {t}\right)
-
\left(r _ {t + 1} + \gamma q _ {t} \left(s _ {t + 1}, a _ {t + 1}\right)\right)
\right].
\tag{7.12}
$$

等价地写成“朝目标移动”的形式：

$$
q _ {t + 1} \left(s _ {t}, a _ {t}\right)
=
q _ {t} \left(s _ {t}, a _ {t}\right)
+
\alpha_ {t} \left(s _ {t}, a _ {t}\right)
\left[
\underbrace{
r _ {t + 1} + \gamma q _ {t} \left(s _ {t + 1}, a _ {t + 1}\right)
}_{\text{Sarsa TD target 目标}}
-
\underbrace{
q _ {t} \left(s _ {t}, a _ {t}\right)
}_{\text{当前估计}}
\right].
$$

读法：这一步访问了 $(s_t,a_t)$，于是只更新这个动作值；目标是“一步奖励 $r_{t+1}$ + 下一个状态实际选出的下一个动作 $a_{t+1}$ 的折扣价值”。

其他没访问到的状态-动作对保持不变：

$$
q _ {t + 1} (s, a) = q _ {t} (s, a),
\quad
\text{for all }(s,a)\neq(s_t,a_t).
$$

⚠️ **Sarsa 多出来的关键变量是 $a_{t+1}$。** 它不是只看下个状态 $s_{t+1}$，而是还要看策略在 $s_{t+1}$ 下实际采样出的动作 $a_{t+1}$。这会让它成为 on-policy 同策略算法：它评估并改进的，正是当前正在用来采样的那个策略。

### 2. 为什么叫 Sarsa

每次更新需要一串五元组：

$$
\left(s_t,a_t,r_{t+1},s_{t+1},a_{t+1}\right).
$$

按英文首字母就是：

$$
\text{State-Action-Reward-State-Action}
\quad\Rightarrow\quad
\text{Sarsa}.
$$

这个名字其实很朴素：它直接把算法每一步要吃进去的数据样本写在脸上。

### 3. Sarsa 在数学上求解什么方程

Sarsa 是一个 stochastic approximation 随机近似算法，用来求给定策略 $\pi$ 的 action-value Bellman equation 动作值贝尔曼方程：

$$
q _ {\pi} (s, a)
=
\mathbb {E}
\left[
R + \gamma q _ {\pi} \left(S ^ {\prime}, A ^ {\prime}\right)
\mid s, a
\right],
\quad
\text{for all }(s,a).
\tag{7.13}
$$

拆开读：

$$
\underbrace{q_\pi(s,a)}_{\text{从 }s\text{ 执行动作 }a\text{ 的真价值}}
=
\mathbb E\left[
\underbrace{R}_{\text{即时奖励}}
+
\gamma
\underbrace{q_\pi(S',A')}_{\text{下个状态按 }\pi\text{ 选动作后的动作值}}
\mid s,a
\right].
$$

这里 $A'$ 是到达 $S'$ 之后，再按同一个策略 $\pi$ 采样出来的动作。因此 Bellman 方程里既有环境随机性 $S',R$，也有策略随机性 $A'$。

Box 7.3 从第 2.8.2 节的动作值 Bellman 方程出发：

$$
\begin{aligned}
q _ {\pi} (s, a)
&=
\sum_ {r} r p (r | s, a)
+
\gamma
\sum_ {s ^ {\prime}} \sum_ {a ^ {\prime}}
q _ {\pi} \left(s ^ {\prime}, a ^ {\prime}\right)
p \left(s ^ {\prime} | s, a\right)
\pi \left(a ^ {\prime} | s ^ {\prime}\right).
\tag{7.14}
\end{aligned}
$$



读法：先拿到奖励的期望，再枚举所有可能的下个状态 $s'$ 和下个动作 $a'$，把 $q_\pi(s',a')$ 按发生概率加权平均。

关键分解是：

$$
p(s',a'|s,a)
=
p(s'|s,a)p(a'|s',s,a)
=
p(s'|s,a)\pi(a'|s').
$$

第二个等号用的是 Markov 性质和策略定义：到了 $s'$ 之后，下一动作只由当前策略在 $s'$ 的分布决定，不再额外依赖旧的 $s,a$。

代回去：

$$
q _ {\pi} (s, a)
=
\sum_ {r} r p (r | s, a)
+
\gamma
\sum_ {s ^ {\prime}} \sum_ {a ^ {\prime}}
q _ {\pi} (s ^ {\prime}, a ^ {\prime})
p (s ^ {\prime}, a ^ {\prime} | s, a).
$$

这正是期望形式：

$$
q_\pi(s,a)
=
\mathbb E[
R+\gamma q_\pi(S',A')
\mid s,a].
$$

所以 Sarsa 的单样本目标：

$$
r_{t+1}+\gamma q_t(s_{t+1},a_{t+1})
$$

就是在用一次经验样本近似这个 Bellman 期望。

### 4. 一个最小手算例子：更新一个动作值

设 $\gamma=0.9$，学习率 $\alpha=0.5$。当前有两个状态 $A,B$，每个状态两个动作：$\text{Left},\text{Right}$。当前估计为：

| 状态-动作 | 当前 $q_t$ |
|---|---:|
| $q_t(A,\text{Right})$ | 0 |
| $q_t(B,\text{Left})$ | 4 |
| $q_t(B,\text{Right})$ | 1 |

现在采到一步 Sarsa 样本：

$$
s_t=A,\quad
a_t=\text{Right},\quad
r_{t+1}=2,\quad
s_{t+1}=B,\quad
a_{t+1}=\text{Left}.
$$

Sarsa TD target 是：

$$
r_{t+1}+\gamma q_t(s_{t+1},a_{t+1})
=
2+0.9q_t(B,\text{Left})
=
2+0.9\times4
=
5.6.
$$

于是更新：

$$
\begin{aligned}
q_{t+1}(A,\text{Right})
&=
q_t(A,\text{Right})
+
\alpha
\left[
5.6-q_t(A,\text{Right})
\right]\\
&=
0+0.5(5.6-0)
=2.8.
\end{aligned}
$$

没访问到的动作值不变：

$$
q_{t+1}(B,\text{Left})=4,\qquad
q_{t+1}(B,\text{Right})=1.
$$

| 步骤 | 样本 | TD target | 更新前 $q(A,\text{Right})$ | 更新后 $q(A,\text{Right})$ |
|---:|---|---:|---:|---:|
| 0 | $(A,\text{Right},2,B,\text{Left})$ | 5.6 | 0 | 2.8 |

⚠️ **如果下一个实际动作变成 $\text{Right}$，target 会变。** 假如 $a_{t+1}=\text{Right}$，则 target 是：

$$
2+0.9q_t(B,\text{Right})
=
2+0.9\times1
=2.9.
$$

这正是 Sarsa 的 on-policy 味道：它学到的价值会反映当前策略实际会怎么走，而不是只幻想下个状态一定选最大动作。

### 5. 收敛条件：每个状态-动作对都要充分访问

Theorem 7.2 说：给定策略 $\pi$，如果 Sarsa 更新式 (7.12) 中的学习率对所有 $(s,a)$ 都满足：

$$
\sum_t\alpha_t(s,a)=\infty,
\qquad
\sum_t\alpha_t^2(s,a)<\infty,
$$

那么：

$$
q_t(s,a)\to q_\pi(s,a),
\quad
\text{almost surely as }t\to\infty,
\quad
\forall(s,a).
$$

这和 7.1 的 TD 收敛定理几乎一模一样，只是对象从 $s$ 换成了 $(s,a)$。

⚠️ **这次“充分访问”的要求更强。** 7.1 要求每个状态 $s$ 被访问足够多；Sarsa 要求每个状态-动作对 $(s,a)$ 被访问足够多。因为如果某个动作在某个状态下几乎没被试过，你就没有样本去估计它的 $q_\pi(s,a)$。

这也是为什么后面做控制时要用 $\epsilon$-greedy：它让非贪心动作也有一定概率被试到，不至于太早把探索关死。

### 6. 用 Sarsa 学习最优策略：评估和改进交替进行

到这里，Sarsa 还只是“给定 $\pi$，估计 $q_\pi$”。为了学习更优策略，原书把 Sarsa 和 policy improvement 策略改进结合起来，也仍然称为 Sarsa。

Algorithm 7.1 的每一步有两个核心动作：

1. **更新刚访问的动作值。**

$$
q _ {t + 1} \left(s _ {t}, a _ {t}\right)
=
q _ {t} \left(s _ {t}, a _ {t}\right)
- \alpha_ {t} \left(s _ {t}, a _ {t}\right)
\left[
q _ {t} \left(s _ {t}, a _ {t}\right)
-
\left(r _ {t + 1} + \gamma q _ {t} \left(s _ {t + 1}, a _ {t + 1}\right)\right)
\right].
$$

2. **把当前状态 $s_t$ 的策略更新成对 $q_{t+1}$ 的 $\epsilon$-greedy policy。**

若 $a$ 是当前最大动作：

$$
\pi_ {t + 1} (a | s _ {t})
=
1 - \frac {\epsilon}{| \mathcal {A} (s _ {t}) |}
\left(| \mathcal {A} (s _ {t}) | - 1\right),
$$

否则：

$$
\pi_ {t + 1} (a | s _ {t})
=
\frac {\epsilon}{| \mathcal {A} (s _ {t}) |}.
$$

这和第 5 章 MC $\epsilon$-greedy 控制的思想相同：大部分时间选当前最好的动作，小概率探索其他动作。

注意这不是“先把当前策略评估到完全准确，再统一改进策略”。它是每走一步就更新一点 $q$，再马上更新一点策略，然后立刻用新策略继续采样：

$$
\text{采样}
\to
\text{更新 }q
\to
\text{更新 }\pi
\to
\text{继续采样}.
$$

这就是 generalized policy iteration 广义策略迭代：policy evaluation 和 policy improvement 交织在一起、彼此推动。

### 7. Figure 7.2：路径学习例子

![原书图 7.2 左：Sarsa 学到的网格路径策略](../../images/7db7964fb8f11692b5d7e2fcda3a270d307aa642d6c571c3ef173d29c8d727df.jpg)

![原书图 7.2 右：每个 episode 的总奖励和长度](../../images/9f6207fd531d7ea7e66eb5d89925b21561c50d1f0046be04f33031b3e069e598.jpg)

> **原书图 7.2**：所有 episode 从左上角开始，到蓝色 target 状态结束；黄色格子是 forbidden states。左图显示 Sarsa 学到的最终策略，右图显示训练过程中每个 episode 的总奖励和长度变化。

这个例子的奖励设置是：

$$
r_{\mathrm{target}}=0,\qquad
r_{\mathrm{forbidden}}=r_{\mathrm{boundary}}=-10,\qquad
r_{\mathrm{other}}=-1.
$$

所以智能体的目标不是“拿到正奖励”，而是尽快到达终点，并尽量避免撞墙或进入 forbidden states。因为普通移动每步都是 $-1$，episode 越短，总惩罚越小。

右上图的 total rewards 总奖励逐渐上升，意思是：早期乱走时经常撞边界、踩 forbidden states、绕远路，所以总奖励很负；后期路径变短、错误变少，总奖励接近 0。

右下图的 episode length 逐渐下降，意思是：策略越来越会从起点走到目标。偶尔出现突然变长或总奖励暴跌，是因为 $\epsilon$-greedy 仍然保留探索概率，智能体有时会故意或随机选到非最优动作。

⚠️ **图中的学习目标不是求所有状态的全局最优策略。** 原书特别提醒：这个任务每个 episode 都从固定起点出发，只需要找到从起点到目标的好路径。因此很多远离路径的状态可能没有充分探索，它们的策略不一定最优。

### 8. Expected Sarsa：把下个动作的随机性求平均

普通 Sarsa 的 target 是：

$$
r_{t+1}+\gamma q_t(s_{t+1},a_{t+1}).
$$

这里 $a_{t+1}$ 是实际采样出来的动作，所以 target 会受到下一动作采样随机性的影响。

Expected Sarsa 把这一步改成对策略下所有动作求期望：

$$
q _ {t + 1} (s _ {t}, a _ {t})
=
q _ {t} (s _ {t}, a _ {t})
- \alpha_ {t} (s _ {t}, a _ {t})
\Big[
q _ {t} (s _ {t}, a _ {t})
-
\left(
r _ {t + 1}
+
\gamma
\mathbb {E} [ q _ {t} (s _ {t + 1}, A) ]
\right)
\Big].
$$

其中：

$$
\mathbb {E} [ q _ {t} (s _ {t + 1}, A) ]
=
\sum_a \pi_t(a|s_{t+1})q_t(s_{t+1},a)
\doteq
v_t(s_{t+1}).
$$

读法：到了 $s_{t+1}$ 后，不再只看一次实际抽中的 $a_{t+1}$，而是把当前策略可能选的所有动作按概率加权平均。

普通 Sarsa 与 Expected Sarsa 的差别可以压缩成一行：

| 算法             | TD target                                           |
| -------------- | --------------------------------------------------- |
| Sarsa          | $r_{t+1}+\gamma q_t(s_{t+1},a_{t+1})$               |
| Expected Sarsa | $r_{t+1}+\gamma\sum_a\pi_t(as_{t+1})q_t(s_{t+1},a)$ |

Expected Sarsa 的好处是方差更低：它少采样了一个随机动作 $a_{t+1}$。代价是要对动作集合求和，动作很多时计算会稍贵。

式 (7.15) 看起来有点绕：

$$
q _ {\pi} (s, a)
=
\mathbb {E}
\Big[
R _ {t + 1}
+
\gamma
\mathbb {E}
[q _ {\pi} (S _ {t + 1}, A _ {t + 1})
\mid S _ {t + 1}]
\mid
S _ {t} = s, A _ {t} = a
\Big].
\tag{7.15}
$$

但内部期望其实就是：

$$
\mathbb {E}
\left[
q _ {\pi} \left(S _ {t + 1}, A _ {t + 1}\right)
\mid S _ {t + 1}
\right]
=
\sum_{a'}q_\pi(S_{t+1},a')\pi(a'|S_{t+1})
=
v_\pi(S_{t+1}).
$$

代回去就变成：

$$
q_\pi(s,a)
=
\mathbb E[
R_{t+1}
+
\gamma v_\pi(S_{t+1})
\mid
S_t=s,A_t=a
],
$$

也就是熟悉的动作值 Bellman 方程。

### 9. 本节闭环

7.2 把 7.1 的 TD 思想从状态值推广到动作值：

$$
v_t(s_t)
\quad\leadsto\quad
q_t(s_t,a_t).
$$

一旦学的是 $q(s,a)$，就能在每个状态下比较动作，并接上 $\epsilon$-greedy 策略改进。Sarsa 因此从 policy evaluation 走向了 control 控制。

本节要抓住三句话：

| 句子 | 含义 |
|---|---|
| Sarsa 的样本是 $(s_t,a_t,r_{t+1},s_{t+1},a_{t+1})$ | 更新依赖下一步实际动作 |
| Sarsa 是 on-policy | 它用当前策略采样，也评估当前策略 |
| Sarsa + $\epsilon$-greedy = 广义策略迭代 | 每步交替做一点评估和一点改进 |

下一节 7.3 会继续推广：不是只看一步 TD target，而是看 $n$-step Sarsa，把 MC 的长回报和 TD 的一步自举连成一条连续谱。

---

## 我的疑问与解答

**问：Box 7.2 的收敛证明到底在干嘛？**

答：它在把 TD 更新式翻译成第 6 章随机近似定理能识别的形状。原来我们看的是价值 $v_t(s)$，证明里改看误差 $\Delta_t(s)=v_t(s)-v_\pi(s)$。如果能证明误差 $\Delta_t(s)\to0$，就等于证明价值估计 $v_t(s)$ 收敛到真值 $v_\pi(s)$。接着把 TD 更新整理成

$$
\Delta_{t+1}(s)
=
(1-\alpha_t(s))\Delta_t(s)+\alpha_t(s)\eta_t(s).
$$

这表示：下一步误差由旧误差和样本扰动组成。然后证明这个扰动在期望意义上被 $\gamma<1$ 压缩，再加上学习率条件和方差有界，就能套用第 6 章定理。

**问：为什么实践中常用小的常数学习率 $\alpha$ 时，$\sum_t\alpha_t^2(s)<\infty$ 不成立？**

答：因为常数学习率不会随时间变小。比如 $\alpha_t(s)=0.1$，那么 $\alpha_t^2(s)=0.01$，平方和就是：

$$
0.01+0.01+0.01+\cdots=\infty.
$$

所以它不满足“平方和有限”的条件。递减步长如 $\alpha_t=1/t$ 不一样：它本身的和发散，保证算法还能继续学；但平方和 $\sum_t1/t^2$ 收敛，保证随机噪声不会无限累积。

直觉是：常数学习率会让估计值在真值附近持续小幅波动；递减学习率会让后期更新越来越小，更容易严格证明收敛到固定真值。

---

## 脉络总结 / 要点速记

7.1 一句话：TD learning 用一步样本构造 Bellman target，并用随机近似的方式在线估计给定策略的状态值。

7.2 一句话：Sarsa 把 TD 从 $v(s)$ 推广到 $q(s,a)$，用样本 $(s_t,a_t,r_{t+1},s_{t+1},a_{t+1})$ 估计动作值，并通过 $\epsilon$-greedy 策略改进学习更好的策略。

| 关键词 | 速记 |
|---|---|
| TD target | $\bar v_t=r_{t+1}+\gamma v_t(s_{t+1})$ |
| TD error | 本书写作 $\delta_t=v_t(s_t)-\bar v_t$ |
| TD update | $v_{t+1}(s_t)=v_t(s_t)-\alpha_t(s_t)\delta_t$ |
| bootstrapping | 用 $v_t(s_{t+1})$ 这个估计值来更新 $v_t(s_t)$ |
| online | 每来一步样本就能更新 |
| convergence | 在 Robbins-Monro 型步长条件和足够访问下，$v_t(s)\to v_\pi(s)$ |
| Sarsa target | $r_{t+1}+\gamma q_t(s_{t+1},a_{t+1})$ |
| Sarsa update | $q_{t+1}(s_t,a_t)=q_t(s_t,a_t)+\alpha[\text{target}-q_t(s_t,a_t)]$ |
| on-policy | 下一动作 $a_{t+1}$ 来自当前正在执行的策略 |
| Expected Sarsa | 用 $\sum_a\pi(a|s_{t+1})q_t(s_{t+1},a)$ 替代采样动作 $q_t(s_{t+1},a_{t+1})$ |

易错点：

- TD 本节估计的是给定策略的 $v_\pi$，不是直接求最优策略。
- 未访问状态不更新，式 (7.2) 不能在理解上丢掉。
- 本书 TD error 的符号是“当前估计 - target”，和很多教材常见写法相反。
- TD target 里用了当前估计 $v_t(s_{t+1})$，所以它是 bootstrapping，不是完整回报。
- 收敛条件要求每个状态都被充分访问；探索不足时，再漂亮的更新式也学不到没见过的地方。
- Sarsa 的收敛条件要求每个状态-动作对都被充分访问，比只访问每个状态更强。
- Sarsa 的 target 用的是实际采样的 $a_{t+1}$，不是 $\max_a q(s_{t+1},a)$；这一点会在 7.4 和 Q-learning 形成鲜明对比。
