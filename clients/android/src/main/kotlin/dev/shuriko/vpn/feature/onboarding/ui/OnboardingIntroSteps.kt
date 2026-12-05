package dev.shuriko.vpn.feature.onboarding.ui

import android.view.HapticFeedbackConstants
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Flight
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.NoAccounts
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.SportsEsports
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.components.ShurikoWordmark
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ValuePropStep(
    onGetStarted: () -> Unit,
    onOpenLogin: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    BoxWithConstraints(
        modifier = Modifier.fillMaxSize(),
    ) {
        val viewportHeight = maxHeight
        val isCompactHeight = viewportHeight < 600.dp
        val mapHeight = (viewportHeight * if (isCompactHeight) 0.30f else 0.35f)
            .coerceIn(156.dp, 276.dp)
        // Content begins inside the lower faded zone of the globe cap so the layout feels continuous.
        val contentTopOffset = mapHeight * if (isCompactHeight) 0.68f else 0.74f

        val wordmarkToBadgeGap = if (isCompactHeight) dimens.md else dimens.sectionGap
        val badgeToTitleGap = if (isCompactHeight) dimens.md else dimens.xl
        val titleToSubtitleGap = if (isCompactHeight) dimens.sm else dimens.md
        val subtitleToChipsGap = if (isCompactHeight) dimens.lg else 22.dp
        val midMinPadding = if (isCompactHeight) dimens.sectionGap else 24.dp

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = viewportHeight),
            ) {
                OnboardingStep1GlobeHero(
                    height = mapHeight,
                    modifier = Modifier.align(Alignment.TopCenter),
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = viewportHeight)
                        .padding(
                            start = dimens.screenHorizontal,
                            end = dimens.screenHorizontal,
                            top = contentTopOffset,
                            bottom = dimens.md,
                        ),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = midMinPadding),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        ShurikoWordmark(large = true)

                        Spacer(Modifier.height(wordmarkToBadgeGap))

                        Box(
                            modifier = Modifier
                                .clip(MaterialTheme.shapes.extraSmall)
                                .background(colors.crimsonContainer.copy(alpha = if (colors.isDark) 0.55f else 0.90f))
                                .border(
                                    width = dimens.hairlineBorder,
                                    color = colors.crimson.copy(alpha = 0.40f),
                                    shape = MaterialTheme.shapes.extraSmall,
                                )
                                .padding(horizontal = dimens.md, vertical = dimens.xs),
                        ) {
                            Text(
                                text = stringResource(R.string.onboarding_value_badge),
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.crimsonBright,
                            )
                        }

                        Spacer(Modifier.height(badgeToTitleGap))

                        Text(
                            text = stringResource(R.string.onboarding_value_title),
                            style = MaterialTheme.typography.displayMedium,
                            color = colors.textPrimary,
                            textAlign = TextAlign.Center,
                        )

                        Spacer(Modifier.height(titleToSubtitleGap))

                        Text(
                            text = stringResource(R.string.onboarding_value_subtitle),
                            style = MaterialTheme.typography.bodyLarge,
                            color = colors.textSecondary,
                            textAlign = TextAlign.Center,
                        )

                        Spacer(Modifier.height(subtitleToChipsGap))

                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(dimens.sm, Alignment.CenterHorizontally),
                            verticalArrangement = Arrangement.spacedBy(dimens.sm),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            OnboardingValuePill(Icons.Outlined.Bolt, stringResource(R.string.onboarding_value_pill_speed))
                            OnboardingValuePill(Icons.Outlined.Key, stringResource(R.string.onboarding_value_pill_private))
                            OnboardingValuePill(Icons.Outlined.NoAccounts, stringResource(R.string.onboarding_value_pill_no_account))
                        }
                    }

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        ShurikoActionButton(
                            text = stringResource(R.string.onboarding_value_cta),
                            onClick = onGetStarted,
                            style = ShurikoButtonStyle.HERO_PRIMARY,
                            modifier = Modifier.testTag("onboarding_get_started_button"),
                        )

                        Spacer(Modifier.height(dimens.md))

                        Row(
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .clip(MaterialTheme.shapes.small)
                                .clickable(
                                    role = Role.Button,
                                    onClick = onOpenLogin,
                                )
                                .padding(horizontal = dimens.md, vertical = dimens.sm)
                                .testTag("onboarding_login_link"),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                text = stringResource(R.string.onboarding_value_login_prefix),
                                style = MaterialTheme.typography.bodySmall,
                                color = colors.textMuted,
                            )
                            Text(
                                text = stringResource(R.string.onboarding_value_login_action),
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                color = colors.crimsonBright,
                            )
                        }

                        Spacer(Modifier.height(dimens.sm))
                    }
                }
            }
        }
    }
}

@Composable
internal fun PersonalizationStep(
    selectedUseCases: Set<VpnUseCase>,
    hapticFeedback: Boolean,
    onToggleUseCase: (VpnUseCase) -> Unit,
    onContinue: () -> Unit,
    onSkip: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val view = LocalView.current

    val handleToggle: (VpnUseCase) -> Unit = { goal ->
        if (hapticFeedback) {
            runCatching {
                view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            }
        }
        onToggleUseCase(goal)
    }

    BoxWithConstraints(
        modifier = Modifier.fillMaxSize(),
    ) {
        val viewportHeight = maxHeight
        val isCompactHeight = viewportHeight < 640.dp
        val headerToGridGap = if (isCompactHeight) dimens.sectionGap else dimens.blockGap

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = viewportHeight)
                    .padding(
                        horizontal = dimens.screenHorizontal,
                        vertical = dimens.md,
                    ),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = stringResource(R.string.onboarding_goals_title),
                        style = MaterialTheme.typography.displaySmall,
                        color = colors.textPrimary,
                    )

                    Spacer(Modifier.height(dimens.sm))

                    Text(
                        text = stringResource(R.string.onboarding_goals_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary,
                    )

                    Spacer(Modifier.height(headerToGridGap))

                    val pairedGoals = VpnUseCase.entries.take(4).chunked(2)
                    val trailingGoal = VpnUseCase.entries.getOrNull(4)

                    Column(verticalArrangement = Arrangement.spacedBy(dimens.cardGap)) {
                        pairedGoals.forEach { rowGoals ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Max),
                                horizontalArrangement = Arrangement.spacedBy(dimens.cardGap),
                            ) {
                                rowGoals.forEach { goal ->
                                    GoalOptionTile(
                                        goal = goal,
                                        selected = goal in selectedUseCases,
                                        compact = isCompactHeight,
                                        onToggle = { handleToggle(goal) },
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxHeight(),
                                    )
                                }
                            }
                        }

                        if (trailingGoal != null) {
                            GoalOptionWideTile(
                                goal = trailingGoal,
                                selected = trailingGoal in selectedUseCases,
                                onToggle = { handleToggle(trailingGoal) },
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = dimens.blockGap),
                ) {
                    ShurikoActionButton(
                        text = stringResource(R.string.onboarding_continue),
                        onClick = onContinue,
                        style = ShurikoButtonStyle.HERO_PRIMARY,
                        modifier = Modifier.testTag("onboarding_goals_continue_button"),
                    )

                    Spacer(Modifier.height(dimens.xs))

                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        ShurikoActionButton(
                            text = stringResource(R.string.onboarding_skip),
                            onClick = onSkip,
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_goals_skip_button"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun TrustStep(
    onContinue: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    BoxWithConstraints(
        modifier = Modifier.fillMaxSize(),
    ) {
        val viewportHeight = maxHeight
        val isCompactHeight = viewportHeight < 640.dp
        val subtitleToCardsGap = if (isCompactHeight) dimens.sectionGap else dimens.blockGap

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = viewportHeight)
                    .padding(
                        horizontal = dimens.screenHorizontal,
                        vertical = dimens.md,
                    ),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = stringResource(R.string.onboarding_trust_title),
                        style = MaterialTheme.typography.displaySmall,
                        color = colors.textPrimary,
                    )

                    Spacer(Modifier.height(dimens.sm))

                    Text(
                        text = stringResource(R.string.onboarding_trust_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary,
                    )

                    Spacer(Modifier.height(subtitleToCardsGap))

                    Column(verticalArrangement = Arrangement.spacedBy(dimens.cardGap)) {
                        TrustProofCard(
                            icon = Icons.Outlined.VisibilityOff,
                            accentColor = colors.emerald,
                            containerColor = colors.emeraldContainer,
                            title = stringResource(R.string.onboarding_trust_nologs_title),
                            body = stringResource(R.string.onboarding_trust_nologs_body),
                            testTag = "onboarding_trust_nologs_card",
                        )
                        TrustProofCard(
                            icon = Icons.Outlined.VerifiedUser,
                            accentColor = colors.crimsonBright,
                            containerColor = colors.crimsonContainer,
                            title = stringResource(R.string.onboarding_trust_audit_title),
                            body = stringResource(R.string.onboarding_trust_audit_body),
                            testTag = "onboarding_trust_audit_card",
                        )
                        TrustProofCard(
                            icon = Icons.Outlined.Gavel,
                            accentColor = colors.amber,
                            containerColor = colors.amberContainer,
                            title = stringResource(R.string.onboarding_trust_jurisdiction_title),
                            body = stringResource(R.string.onboarding_trust_jurisdiction_body),
                            testTag = "onboarding_trust_jurisdiction_card",
                        )
                    }
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = dimens.blockGap),
                ) {
                    ShurikoActionButton(
                        text = stringResource(R.string.onboarding_continue),
                        onClick = onContinue,
                        style = ShurikoButtonStyle.HERO_PRIMARY,
                        modifier = Modifier.testTag("onboarding_trust_continue_button"),
                    )

                    Spacer(Modifier.height(dimens.sm))
                }
            }
        }
    }
}

@Composable
private fun OnboardingValuePill(
    icon: ImageVector,
    label: String,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Row(
        modifier = Modifier
            .clip(MaterialTheme.shapes.small)
            .background(colors.glassSurface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.small,
            )
            .padding(
                horizontal = dimens.trustPillHorizontalPadding,
                vertical = dimens.trustPillVerticalPadding,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.crimsonBright,
            modifier = Modifier.size(dimens.inlineIconSmall),
        )
        Spacer(Modifier.width(dimens.xs))
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = colors.textSecondary,
            maxLines = 1,
        )
    }
}

@Composable
private fun GoalOptionTile(
    goal: VpnUseCase,
    selected: Boolean,
    compact: Boolean,
    onToggle: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val borderColor by animateColorAsState(
        targetValue = if (selected) colors.crimson else colors.border,
        animationSpec = tween(durationMillis = 180),
        label = "goal-tile-border-${goal.storageKey}",
    )
    val bgColor by animateColorAsState(
        targetValue = if (selected) colors.selectedRowTint else colors.surface,
        animationSpec = tween(durationMillis = 180),
        label = "goal-tile-bg-${goal.storageKey}",
    )

    Column(
        modifier = modifier
            .defaultMinSize(minHeight = if (compact) 104.dp else 118.dp)
            .clip(MaterialTheme.shapes.medium)
            .background(bgColor)
            .drawBehind {
                if (selected) {
                    val glowRadius = size.maxDimension * 0.78f
                    val glowAlpha = if (colors.isDark) 0.24f else 0.14f
                    drawCircle(
                        brush = Brush.radialGradient(
                            colorStops = arrayOf(
                                0.0f to colors.crimsonBright.copy(alpha = glowAlpha),
                                0.55f to colors.crimson.copy(alpha = glowAlpha * 0.35f),
                                1.0f to Color.Transparent,
                            ),
                            center = Offset(size.width * 0.26f, size.height * 0.28f),
                            radius = glowRadius,
                        ),
                        radius = glowRadius,
                        center = Offset(size.width * 0.26f, size.height * 0.28f),
                    )
                }
            }
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.medium,
            )
            .toggleable(
                value = selected,
                role = Role.Checkbox,
                onValueChange = { onToggle() },
            )
            .padding(dimens.cardPadding)
            .testTag("onboarding_goal_${goal.storageKey}"),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top,
        ) {
            GoalIconBadge(goal = goal, selected = selected)
            GoalSelectionIndicator(selected = selected)
        }

        Spacer(Modifier.height(if (compact) dimens.md else dimens.xl))

        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = stringResource(goal.titleRes),
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = stringResource(goal.descRes),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun GoalOptionWideTile(
    goal: VpnUseCase,
    selected: Boolean,
    onToggle: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val borderColor by animateColorAsState(
        targetValue = if (selected) colors.crimson else colors.border,
        animationSpec = tween(durationMillis = 180),
        label = "goal-wide-border-${goal.storageKey}",
    )
    val bgColor by animateColorAsState(
        targetValue = if (selected) colors.selectedRowTint else colors.surface,
        animationSpec = tween(durationMillis = 180),
        label = "goal-wide-bg-${goal.storageKey}",
    )

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 76.dp)
            .clip(MaterialTheme.shapes.medium)
            .background(bgColor)
            .drawBehind {
                if (selected) {
                    val glowRadius = size.width * 0.56f
                    val glowAlpha = if (colors.isDark) 0.22f else 0.13f
                    drawCircle(
                        brush = Brush.radialGradient(
                            colorStops = arrayOf(
                                0.0f to colors.crimsonBright.copy(alpha = glowAlpha),
                                0.55f to colors.crimson.copy(alpha = glowAlpha * 0.35f),
                                1.0f to Color.Transparent,
                            ),
                            center = Offset(size.width * 0.14f, size.height * 0.5f),
                            radius = glowRadius,
                        ),
                        radius = glowRadius,
                        center = Offset(size.width * 0.14f, size.height * 0.5f),
                    )
                }
            }
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.medium,
            )
            .toggleable(
                value = selected,
                role = Role.Checkbox,
                onValueChange = { onToggle() },
            )
            .padding(dimens.cardPadding)
            .testTag("onboarding_goal_${goal.storageKey}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        GoalIconBadge(goal = goal, selected = selected)

        Spacer(Modifier.width(dimens.xl))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = stringResource(goal.titleRes),
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = stringResource(goal.descRes),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        }

        Spacer(Modifier.width(dimens.md))

        GoalSelectionIndicator(selected = selected)
    }
}

@Composable
private fun GoalIconBadge(
    goal: VpnUseCase,
    selected: Boolean,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val tint = if (selected) colors.crimsonBright else colors.textSecondary
    val badgeBg = if (selected) colors.crimsonContainer else colors.surfaceHigh
    val badgeBorder = if (selected) colors.crimson.copy(alpha = 0.45f) else colors.borderSubtle

    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(MaterialTheme.shapes.small)
            .background(badgeBg)
            .border(
                width = dimens.hairlineBorder,
                color = badgeBorder,
                shape = MaterialTheme.shapes.small,
            ),
        contentAlignment = Alignment.Center,
    ) {
        when (goal) {
            VpnUseCase.PUBLIC_WIFI -> {
                Icon(
                    painter = painterResource(R.drawable.ic_usecase_public_wifi),
                    contentDescription = null,
                    tint = tint,
                    modifier = Modifier.size(21.dp),
                )
            }

            else -> {
                Icon(
                    imageVector = goal.vectorIcon(),
                    contentDescription = null,
                    tint = tint,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

@Composable
private fun GoalSelectionIndicator(selected: Boolean) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Box(
        modifier = Modifier
            .size(20.dp)
            .clip(CircleShape)
            .background(if (selected) colors.crimson else colors.surfaceHigh)
            .border(
                width = dimens.hairlineBorder,
                color = if (selected) colors.crimson else colors.cardHighlight,
                shape = CircleShape,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) {
            Icon(
                imageVector = Icons.Outlined.Check,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(13.dp),
            )
        }
    }
}

@Composable
private fun TrustProofCard(
    icon: ImageVector,
    accentColor: Color,
    containerColor: Color,
    title: String,
    body: String,
    testTag: String,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(colors.surface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.border,
                shape = MaterialTheme.shapes.medium,
            )
            .padding(dimens.cardPaddingLarge)
            .testTag(testTag),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(MaterialTheme.shapes.small)
                .background(containerColor.copy(alpha = if (colors.isDark) 0.72f else 0.95f))
                .border(
                    width = dimens.hairlineBorder,
                    color = accentColor.copy(alpha = 0.35f),
                    shape = MaterialTheme.shapes.small,
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = accentColor,
                modifier = Modifier.size(20.dp),
            )
        }

        Spacer(Modifier.width(dimens.xl))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
            )
            Spacer(Modifier.height(dimens.xs))
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        }
    }
}

private fun VpnUseCase.vectorIcon(): ImageVector = when (this) {
    VpnUseCase.STREAMING -> Icons.Outlined.PlayArrow
    VpnUseCase.TRAVEL -> Icons.Outlined.Flight
    VpnUseCase.PUBLIC_WIFI -> Icons.Outlined.VisibilityOff // Handled via ic_usecase_public_wifi
    VpnUseCase.PRIVACY -> Icons.Outlined.VisibilityOff
    VpnUseCase.GAMING -> Icons.Outlined.SportsEsports
}
